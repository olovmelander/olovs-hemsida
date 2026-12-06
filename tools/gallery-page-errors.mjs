/* Keep the response URL in the report even when the player successfully draws a fallback. */
export function watchGalleryErrors(page, base) {
  const origin = new URL(base);
  const localHealth = ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)
    ? new URL('/api/health', origin).href : null;
  const httpFailures = new Map();
  const consoleErrors = [];
  const pageErrors = [];
  const firstLine = text => text.split('\n')[0].slice(0, 300);
  let staticHealthMissing = false;

  page.on('response', response => {
    const status = response.status();
    if (status < 400) return;
    const url = response.url(), method = response.request().method();
    if (status === 404 && method === 'GET' && url === localHealth) {
      staticHealthMissing = true;
      return;
    }
    httpFailures.set(url, `HTTP ${status} ${method} ${url}`);
  });
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push({ url: message.location()?.url, text: firstLine(message.text()) });
  });
  page.on('pageerror', error => pageErrors.push(`Page error: ${firstLine(error.message)}`));

  return (view, field = 'errors') => {
    const problems = new Set([...httpFailures.values(), ...pageErrors]);
    for (const { url, text } of consoleErrors) {
      // Chromium also logs an HTTP error to the console. Only suppress a duplicate backed by a real response.
      if (/^Failed to load resource:.*\bstatus of \d{3}\b/i.test(text) &&
          (httpFailures.has(url) || (staticHealthMissing && url === localHealth && /\bstatus of 404\b/i.test(text)))) continue;
      problems.add(url ? `${text} (${url})` : text);
    }
    view[field] = [...problems];
    if (!view.fail && view[field].length) view.fail = view[field][0];
    return view[field];
  };
}
