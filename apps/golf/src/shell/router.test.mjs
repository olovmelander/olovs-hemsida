/* The legacy URL mapping, tested without a browser: every page name, every view
   key, and the shapes that must NOT be treated as legacy links. These are the
   links this project was shared with, so the mapping is a contract. */
import { describe, it, expect } from 'vitest';
import { legacyTarget, LEGACY_PAGES, VIEW_KEYS, courseUrl, detailedUrl, liveReliveUrl, mapUrl, playUrl, parentHubRoute, previousCourseEntry,
  previousMapEntry, previousStatsEntry, reliveId, reliveMapUrl, reliveStatsUrl, reliveUrl } from './router.js';

const q = url => Object.fromEntries(new URLSearchParams(url.split('?')[1]));

describe('legacyTarget', () => {
  it('maps every standalone page to its course', () => {
    for (const [file, slug] of Object.entries(LEGACY_PAGES))
      expect(q(legacyTarget('/' + file, ''))).toEqual({ bana: slug });
  });

  it('carries every view key through, and only those', () => {
    const search = '?' + VIEW_KEYS.map((k, i) => `${k}=v${i}`).join('&') + '&bogus=1';
    const got = q(legacyTarget('/veckefjarden3d.html', search));
    expect(got.bana).toBe('veckefjarden');
    VIEW_KEYS.forEach((k, i) => expect(got[k]).toBe('v' + i));
    expect(got.bogus).toBeUndefined();
  });

  it('carries gl and q — the two an audit caught missing from the plan', () => {
    const got = q(legacyTarget('/angso3d.html', '?gl=1&q=lo'));
    expect(got).toEqual({ bana: 'angso', q: 'lo', gl: '1' });
  });

  it('omits keys the link did not set rather than inventing defaults', () => {
    expect(q(legacyTarget('/puttom3d.html', '?hal=7'))).toEqual({ bana: 'puttom', hal: '7' });
  });

  it('works from a nested path, since the page name is what carries the course', () => {
    expect(q(legacyTarget('/some/where/upsala3d.html', '?vy=top')).bana).toBe('upsala');
  });

  it('maps each page under the name Cloudflare serves it at, without .html', () => {
    for (const [file, slug] of Object.entries(LEGACY_PAGES))
      expect(q(legacyTarget('/' + file.replace(/\.html$/, ''), '?hal=14'))).toEqual({ bana: slug, hal: '14' });
    expect(legacyTarget('/olovs-hemsida/veckefjardensgc', '?gl=1', '/olovs-hemsida/'))
      .toBe('/olovs-hemsida/?bana=veckefjarden&gl=1');
  });

  it('returns null for anything that is not one of the seven pages', () => {
    for (const p of ['/', '/index.html', '/unknown3d.html', '/unknown3d', '/integritet', '/courses/index.json', '/veckefjarden3d.html.html'])
      expect(legacyTarget(p, '?hal=3')).toBeNull();
  });

  it('maps the 2023 viewer to the current championship course under the mount', () => {
    expect(legacyTarget('/olovs-hemsida/veckefjardensgc.html', '?hal=3&gl=1', '/olovs-hemsida/'))
      .toBe('/olovs-hemsida/?bana=veckefjarden&hal=3&gl=1');
  });

  it('takes the course from the filename and drops retired presentation flags', () => {
    expect(legacyTarget('/puttom3d.html', '?bana=visby&hal=3&v2=0&ghibli=0&det=1'))
      .toBe('/?bana=puttom&hal=3&det=1');
  });

  it('does not treat object prototype names as bookmarks', () => {
    for (const name of ['toString', 'constructor', '__proto__'])
      expect(legacyTarget('/' + name, '')).toBeNull();
  });
});

describe('courseUrl', () => {
  it('hands a layout, hole and tee between viewers without starting a real or simulated round', () => {
    const slug = 'bro-hof-castle', context = { hole: 8, tee: '3', preview: true };
    expect(q(detailedUrl(slug, context))).toEqual({ bana: slug, karta: '0', hal: '8', tee: '3' });
    expect(q(mapUrl(slug, context))).toEqual({ bana: slug, karta: '1', hal: '8', tee: '3', runda: 'visa' });
    expect(q(mapUrl(slug, { hole: 0, tee: null }))).toEqual({ bana: slug, karta: '1' });
    expect(q(playUrl(slug))).toEqual({ bana: slug, karta: '0', spela: '1' });
    expect(q(playUrl(slug, context))).toEqual({ bana: slug, karta: '0', hal: '8', tee: '3', spela: '1' });
  });

  it('switches course while preserving quality settings and discarding retired modes', () => {
    expect(courseUrl('puttom', '?bana=angso&ghibli=1&hero=1')).toBe('?bana=puttom&hero=1');
    expect(courseUrl('puttom', '?bana=angso&ghibli=0')).toBe('?bana=puttom');
  });

  it('preserves other persistent engine flags while dropping stale course views', () => {
    const initial = '?bana=angso&hal=14&vy=tee&ljus=dag&q=lo&gl=1&ghibli=1';
    const target = courseUrl('visby', initial);
    expect(target).toBe('?bana=visby&gl=1&q=lo');
  });

  it('generates a clean course url when no search string is provided', () => {
    expect(courseUrl('puttom', '')).toBe('?bana=puttom');
  });
});

describe('hub returns', () => {
  it('links a recorded or example replay to the matching Statistics scorecard', () => {
    expect(q(reliveUrl('upsala', 42))).toEqual({ bana: 'upsala', karta: '0', aterupplev: '42' });
    expect(q(reliveUrl('angso', 1015, { example: true, fromStats: true }))).toMatchObject({ aterupplev: 'exempel-1015', fran: 'statistik' });
    expect(reliveStatsUrl('upsala', 42)).toBe('/#statistik/upsala/42');
    expect(reliveStatsUrl('angso', 'exempel-1015')).toBe('/#statistik/angso/1015?exempel=1');
    expect(reliveStatsUrl('angso', '')).toBe('/#statistik');
    expect(q(liveReliveUrl('angso', 'user-abc-123', 2002))).toEqual({ bana: 'angso', karta: '0', aterupplev: 'live-2002', spelare: 'user-abc-123' });
    expect(reliveId('live-2002')).toEqual({ example: false, shared: false, live: true, id: '2002' });
    expect(reliveStatsUrl('angso', 'live-2002')).toBe('/#vanner');
  });

  it('returns a GPS replay to the archive that opened it, including a different course', () => {
    const base = 'https://example.org/golf/';
    const href = base + reliveUrl('angso', 42, { fromMap: 'visby' });
    const map = base + '?karta=1&bana=visby';
    const visit = { href, referrer: map, base: '/golf/', historyLength: 2 };
    expect(previousMapEntry(visit)).toBe(true);
    expect(previousMapEntry({ ...visit, previousUrl: map })).toBe(true);
    for (const previousUrl of [null, map.replace('visby', 'angso'), map.replace('karta=1', 'karta=0'), map.replace('/golf/', '/'), base + '#statistik']) {
      expect(previousMapEntry({ ...visit, previousUrl })).toBe(false);
    }
    expect(previousMapEntry({ ...visit, historyLength: 1 })).toBe(false);
    expect(reliveMapUrl('angso', 42, new URL(href).searchParams)).toBe('/?bana=visby&karta=1&runda=visa&kort=42&kortbana=angso');
    expect(reliveMapUrl('angso', 42, new URLSearchParams())).toBeNull();
  });

  it('only traverses back to Statistics in the same tab and mount', () => {
    const root = 'https://example.org/golf/';
    const visit = { href: root + '?bana=upsala&aterupplev=42&fran=statistik', base: '/golf/', referrer: root, historyLength: 2 };
    for (const previousUrl of [root + '#statistik', root + 'index.html?utm_source=club#statistik/upsala/42']) {
      expect(previousStatsEntry({ ...visit, previousUrl })).toBe(true);
    }
    for (const previousUrl of [null, root, root + '#installningar', root + '?bana=upsala#statistik',
      'https://example.org/#statistik', 'https://other.example/golf/#statistik']) {
      expect(previousStatsEntry({ ...visit, previousUrl })).toBe(false);
    }
    expect(previousStatsEntry(visit)).toBe(true); // older browser, referrer without its fragment
    expect(previousStatsEntry({ ...visit, historyLength: 1 })).toBe(false);
    expect(previousStatsEntry({ ...visit, referrer: '' })).toBe(false);
    expect(previousStatsEntry({ ...visit, href: root + reliveUrl('upsala', 42) })).toBe(false);
  });

  it('walks shared round links and filter dialogs one level at a time', () => {
    expect(parentHubRoute('#statistik/upsala/42?filter=1')).toBe('statistik/upsala/42');
    expect(parentHubRoute('#statistik/upsala/42')).toBe('statistik/upsala');
    expect(parentHubRoute('#statistik/angso/1015?exempel=1')).toBe('statistik/angso?exempel=1');
    expect(parentHubRoute('#statistik/angso?exempel=1')).toBe('statistik?exempel=1');
    expect(parentHubRoute('#statistik/banor/visby?exempel=1')).toBe('');
    expect(parentHubRoute('#statistik/banor?exempel=1')).toBe('');
    expect(parentHubRoute('#vanner/erik_l?exempel=1')).toBe('vanner?exempel=1');
    expect(parentHubRoute('#vanner?exempel=1')).toBe('');
    expect(parentHubRoute('#statistik?exempel=1')).toBe('');
    expect(parentHubRoute('#statistik/upsala')).toBe('statistik');
    expect(parentHubRoute('#/karta/upsala?hal=10&tee=2')).toBe('karta');
    expect(parentHubRoute('#karta/klubb/bro-hof')).toBe('karta');
    expect(parentHubRoute('#installningar/bag')).toBe('installningar');
    expect(parentHubRoute('#installningar/konto')).toBe('');
    expect(parentHubRoute('#statistik')).toBe('');
  });

  it('recognizes previous viewer entries on this mount without leaving a direct link or new tab', () => {
    const href = 'https://example.org/golf/#installningar', base = '/golf/';
    const referrer = 'https://example.org/golf/?bana=upsala&karta=1';
    const visit = { href, base, referrer, historyLength: 2 };
    expect(previousCourseEntry(visit)).toBe(true);
    expect(previousCourseEntry({ ...visit, previousUrl: referrer + '#meny' })).toBe(true);
    expect(previousCourseEntry({ ...visit, referrer: 'https://example.org/?bana=upsala' })).toBe(false);
    expect(previousCourseEntry({ ...visit, referrer: 'https://elsewhere.org/golf/?bana=upsala' })).toBe(false);
    expect(previousCourseEntry({ ...visit, referrer: '' })).toBe(false);
    expect(previousCourseEntry({ ...visit, previousUrl: null })).toBe(false);
    expect(previousCourseEntry({ ...visit, previousUrl: href })).toBe(false);
    expect(previousCourseEntry({ ...visit, historyLength: 1 })).toBe(false);
    expect(previousCourseEntry({ ...visit, referrer: referrer + '&aterupplev=42' })).toBe(false);
  });
});
