/* Keep the changed routings and exactly one established view from a different
   ground. A published routing without a fixed gallery view still gets hole 1. */
export function courseGalleryViews(views, courses, controls, fallback, published) {
  if (!courses?.length) return views;
  for (const slug of courses) if (!published.has(slug)) throw new Error(`unpublished gallery course: ${slug}`);
  const selected = views.filter(v => courses.includes(v.slug));
  for (const slug of courses) if (!selected.some(v => v.slug === slug)) selected.push(fallback(slug));
  const control = controls.map(id => views.find(v => v.id === id)).find(v => v && !courses.includes(v.slug))
    ?? views.find(v => !courses.includes(v.slug));
  if (control) selected.push(control);
  return selected;
}
