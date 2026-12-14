/* Write the course manifest -- apps/golf/public/courses/index.json, the single
   contract between the pipelines and the app.

   usage: node packages/course-pack/emit-manifest.mjs

   Everything computable is computed (par and tee count from the build's
   card.json, bytes and sha256 from the committed pack -- so the manifest IS the
   currency gate's other half), and the few display strings that used to be
   page literals live in the table below, absorbed verbatim from the six pages'
   headers when the app took over. `hideFrom` is each page's own nth-child
   number: from which tee column the medium-width layout starts hiding.
   Veckefjarden joins this table at the merge phase, not before.               */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { retainedPreparation } from './retained-preparation.mjs';
import { courseSourceRevisions } from '../../tools/course-source-revision.mjs';
import { publishScorecard } from './publish-scorecard.mjs';
import { readPack, sha256, readCard } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'apps/golf/public/courses/index.json');

/* The yellow tee's colour. Every course's table below carries it, and `def` --
   which tee the app opens on -- is derived from it rather than written per
   course, so it cannot drift from the swatch the HUD actually draws. */
const TEE_YELLOW = 0xf0c93a;

/* order is presentation order: the first entry is the default course until the
   phase-5 rail replaces defaults with a choice */
const COURSES = [
  { slug: 'angso', build: 'angsobuild', name: 'Ängsö GK', club: 'Ängsö Golfklubb',
    title: 'Ängsö Golfklubb — Banan i 3D', tag: 'Ängsö', boot: 'Stora Bodarna · Mälaren',
    tees: { names: ['Vit', 'Gul', 'Blå', 'Röd', 'Ora'], cols: [0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  { slug: 'norrfallsviken', build: 'nvgkbuild', name: 'Norrfällsvikens GK', club: 'Norrfällsvikens Golfklubb',
    title: 'Norrfällsvikens GK — Seaside i Höga Kusten, i 3D', tag: 'Seaside', boot: 'Mjällom · Höga Kusten',
    tees: { names: ['Gul', 'Röd', 'Orange'], cols: [0xf0c93a, 0xe0574a, 0xe08b3a], hideFrom: 4 } },
  { slug: 'puttom', build: 'puttombuild', name: 'Puttom', club: 'Örnsköldsviks Golfklubb',
    title: 'Örnsköldsviks GK Puttom — Skogsbana i 3D', tag: 'Örnsköldsviks GK', boot: 'Arnäsvall · Örnsköldsvik',
    tees: { names: ['Vit', 'Gul', 'Röd', 'Orange'], cols: [0xf4f4ee, 0xf0c93a, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  { slug: 'upsala', build: 'upsalabuild', name: 'Upsala GK', club: 'Upsala Golfklubb',
    title: 'Upsala Golfklubb — Banan i 3D', tag: 'Stora banan', boot: 'Håmö gård · Läby',
    tees: { names: ['62', '59', '56', '51', '47', '42'], cols: [0x1a1a1a, 0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  /* The first NINE, and the first course to share another's ground: the same
     terrain, woods and clubhouse as `upsala`, a different set of holes played
     over them, and the Stora banan carried in its scenery so the championship
     course still reads as mown from here. */
  { slug: 'upsala-mellanbanan', build: 'upsalamellanbuild', name: 'Mellanbanan', club: 'Upsala Golfklubb',
    title: 'Upsala GK Mellanbanan — Nio hål i 3D', tag: 'Mellanbanan', boot: 'Håmö gård · Läby',
    tees: { names: ['Vit', 'Gul', 'Blå', 'Röd', 'Orange'], cols: [0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  { slug: 'johannesberg', build: 'johannesbergbuild', name: 'Johannesberg', club: 'Johannesberg Golf & Country Club',
    title: 'Johannesberg Golf & CC — Banan i 3D', tag: 'Gottröra', boot: 'Gottröra · Uppland',
    tees: { names: ['Vit', 'Gul', 'Blå', 'Röd', 'Orange'], cols: [0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  /* Johannesberg is 27 holes: this is the other Donald Steel nine, west and
     north-west of the manor, on the eighteen's ground. Only two tees exist. */
  { slug: 'johannesberg-9', build: 'johannesberg9build', name: 'Johannesberg 9', club: 'Johannesberg Golf & Country Club',
    title: 'Johannesberg Golf & CC — Niohålsbanan i 3D', tag: 'Niohålsbanan', boot: 'Gottröra · Uppland',
    tees: { names: ['Gul', 'Röd'], cols: [0xf0c93a, 0xe0574a], hideFrom: 3 } },
  /* the six-tee course, and the only one whose card lives in banguide/ */
  { slug: 'veckefjarden', build: 'geobuild', name: 'Veckefjärdens GC', club: 'Veckefjärdens Golfklubb',
    title: 'Veckefjärdens GC — Mästerskapsbanan i 3D', tag: 'Mästerskapsbanan', boot: 'Örnsköldsvik · Ångermanland',
    tees: { names: ['65', '61', '58', '55', '48', '40'], cols: [0x1a1a1a, 0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
  /* nine par 3s on the Mästerskapsbanan's ground, and the only course here whose
     card does not reconcile with its own printed totals -- see
     geobuild/card-korthalsbanan.json, which says so in its own note. It is also
     the only unrated one, so every hcp is null and the card prints par alone. */
  { slug: 'veckefjarden-korthalsbanan', build: 'veckefjardenkortbuild', name: 'Korthålsbanan', club: 'Veckefjärdens Golfklubb',
    title: 'Veckefjärdens GC — Korthålsbanan i 3D', tag: 'Korthålsbanan', boot: 'Örnsköldsvik · Ångermanland',
    tees: { names: ['Gul', 'Röd'], cols: [0xf0c93a, 0xe0574a], hideFrom: 3 } },
  { slug: 'ribbingsfors', build: 'ribbingsforsbuild', name: 'Ribbingsfors Golf & Kultur', club: 'Ribbingsfors Golf & Kultur',
    title: 'Ribbingsfors Golf & Kultur — Nio hål i 3D', tag: 'Park & hagmark', boot: 'Gullspång · Skagern',
    cardStatus: 'Hålavstånd och index är preliminära',
    tees: { names: ['Vit', 'Gul', 'Röd'], cols: [0xf4f4ee, 0xf0c93a, 0xe0574a], hideFrom: 4 } },
  { slug: 'visby', build: 'visbybuild', name: 'Visby GK', club: 'Visby Golfklubb',
    title: 'Visby Golfklubb — Banan i 3D', tag: 'Kronholmen', boot: 'Västergarn · Gotland',
    overviewUrl: 'courses/visby/overview.svg',
    // Numbered tees are official; their physical colour associations are unknown.
    /* The six swatches were neutral grey with an explicit def, because the
       colours behind these course-rating names were unknown and the file
       refused to invent a yellow tee. They are known now, read off Caddee's own
       `color` fields: 63 Vit, 59 Svart, 55 GUL, 51 Blå, 46 Orange, 41 Röd. Note
       this card is WHITE-first where both other six-tee cards here are
       black-first, which is why it had to be read rather than copied — and note
       the club uses a DIFFERENT scheme on its nine, where 63/59 and 46/41 swap
       (Caddee carries both blocks; the eighteen is the one whose sort_order
       puts 59 first, agreeing with the SGF widget).
       `def` is gone with the grey: yellow is 55 and the engine derives it, so
       Visby now opens on the tee its members play like every other course. It
       used to open on 59 because SGF's slope table lists 59 first — a display
       order in a calculator, not a statement about who plays what. */
    tees: { names: ['63', '59', '55', '51', '46', '41'], cols: [0xf4f4ee, 0x1a1a1a, 0xf0c93a, 0x4a8fe0, 0xe08b3a, 0xe0574a], hideFrom: 5 } },
  { slug: 'tortuna', build: 'tortunabuild', name: 'Tortuna GK', club: 'Tortuna Golfklubb',
    title: 'Tortuna Golfklubb — Banan i 3D', tag: 'Tortuna · Västerås', boot: 'Tortuna · Västmanland',
    overviewUrl: 'courses/tortuna/overview.svg',
    tees: { names: ['Gul', 'Blå', 'Röd', 'Orange'], cols: [0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 4 } },
  /* Two championship eighteens on one ground, each carrying the other as mown scenery. The club's
     card lists the back tee first on both, and the yellow tee is third on Stadium, second on Castle. */
  { slug: 'bro-hof-stadium', build: 'brohofbuild', name: 'Bro Hof Stadium', club: 'Bro Hof Slott Golf Club',
    title: 'Bro Hof Slott GC — The Stadium Course i 3D', tag: 'The Stadium Course', boot: 'Bro · Mälaren',
    tees: { names: ['Svart', 'Vit', 'Gul', 'Blå', 'Röd'], cols: [0x1a1a1a, 0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a], hideFrom: 5 } },
  { slug: 'bro-hof-castle', build: 'brohofcastlebuild', name: 'Bro Hof Castle', club: 'Bro Hof Slott Golf Club',
    title: 'Bro Hof Slott GC — The Castle Course i 3D', tag: 'The Castle Course', boot: 'Bro · Mälaren',
    tees: { names: ['Vit', 'Gul', 'Blå', 'Röd'], cols: [0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a], hideFrom: 4 } },
  /* Tjusta Gård, Rosersberg: one eighteen. The card (Golf i Sverige's and Caddee's, identical) has two tees. */
  { slug: 'tjusta', build: 'tjustabuild', name: 'Tjusta', club: 'Tjusta Golfklubb',
    title: 'Tjusta Golfklubb — Banan i 3D', tag: 'Tjusta Gård', boot: 'Tjusta Gård · Rosersberg',
    tees: { names: ['Gul', 'Röd'], cols: [0xf0c93a, 0xe0574a], hideFrom: 3 } },
  { slug: 'lidingo', build: 'lidingobuild', name: 'Lidingö GK', club: 'Lidingö Golfklubb',
    title: 'Lidingö Golfklubb — Banan i 3D', tag: 'Sticklinge · Lidingö', boot: 'Lidingö · Stockholm',
    overviewUrl: 'courses/lidingo/overview.svg',
    tees: { names: ['Vit', 'Gul', 'Blå', 'Röd', 'Orange'], cols: [0xf4f4ee, 0xf0c93a, 0x4a8fe0, 0xe0574a, 0xe08b3a], hideFrom: 5 } },
];

// A bounded refresh keeps other courses' published rows intact while a new
// course is being prepared in the same workspace. Full regeneration stays the
// default and still requires every configured pack to exist.
const onlyArg = process.argv.slice(2).find(arg => arg.startsWith('--only='));
const only = onlyArg?.slice('--only='.length);
if (process.argv.slice(2).some(arg => arg !== onlyArg) || (onlyArg && !COURSES.some(c => c.slug === only))) {
  throw new Error('Use emit-manifest.mjs [--only=<configured-course-slug>]');
}
const entries = COURSES.filter(c => !only || c.slug === only).map(c => {
  const cardHoles = readCard(ROOT, c.build);
  const packFile = path.join(ROOT, 'apps/golf/public/courses', c.slug, 'pack.bin');
  const buf = fs.readFileSync(packFile);
  const { header } = readPack(buf);                       /* validates magic + fmt + framing */
  if (header.slug !== c.slug) throw new Error(`${c.slug}: pack header says ${header.slug}`);
  const nTee = cardHoles[0].t.length;
  if (nTee !== c.tees.names.length || nTee !== c.tees.cols.length)
    throw new Error(`${c.slug}: card has ${nTee} tees, display table has ${c.tees.names.length}/${c.tees.cols.length}`);
  /* Which tee a course OPENS on: the yellow one, the tee most members play.
     Found by COLOUR, never by name -- two courses name their tees by course
     rating (Upsala's yellow is '56', Veckefjardens '58') and a name match would
     quietly open those two on the back tee. A course with no yellow is an error
     rather than a fallback, because the default would then be a guess and this
     table is where that decision belongs. */
  const def = c.tees.def ?? c.tees.cols.indexOf(TEE_YELLOW);
  if (!Number.isInteger(def) || def < 0 || def >= nTee)
    throw new Error(`${c.slug}: specify a valid default tee when no verified yellow tee is present`);
  const par = cardHoles.reduce((a, h) => a + h.par, 0);
  /* How many posters the chooser card may cycle through. Counted from what is
     actually committed rather than declared, so a course that loses a poster
     stops advertising it and the card simply cycles fewer -- the same reason
     bytes and sha256 are measured here instead of written down. */
  const dir = path.join(ROOT, 'apps/golf/public/courses', c.slug);
  let photos = 0;
  while (fs.existsSync(path.join(dir, `hero-${photos + 1}.webp`))) photos++;
  /* The land-cover record (tools/build-landcover.mjs) travels BESIDE the pack,
     not inside it: a pack change re-binds every v2 ground, and this is an
     appearance mask for ground beyond the played surfaces. The committed copy
     in the build directory is the source; the served copy is written here so
     one command keeps them equal, and it is fetched by content like the pack
     (sha256 in the manifest, checked at runtime, refused on a mismatch). */
  let landcover = null;
  const lcSrc = path.join(ROOT, c.build, 'landcover.json');
  if (fs.existsSync(lcSrc)) {
    const lcBuf = fs.readFileSync(lcSrc);
    const lcOut = path.join(dir, 'landcover.json');
    if (!fs.existsSync(lcOut) || !fs.readFileSync(lcOut).equals(lcBuf)) fs.writeFileSync(lcOut, lcBuf);
    landcover = { url: `courses/${c.slug}/landcover.json`, bytes: lcBuf.length, sha256: sha256(lcBuf) };
  }
  /* The mown surface (<build>/trace-mown.mjs) rides beside the pack under the
     same rule, and for the same reason the land-cover record does: it is a
     measurement of where the mowing IS, read off Lantmäteriet's orthophoto and
     colour-infrared, and the engine keeps a measured tree off it. A course
     without one is unaffected -- no entry, no fetch, no behaviour. */
  let mownSurface = null;
  const mwSrc = path.join(ROOT, c.build, 'mown-surface.json');
  if (fs.existsSync(mwSrc)) {
    const mwBuf = fs.readFileSync(mwSrc);
    const mwOut = path.join(dir, 'mown-surface.json');
    if (!fs.existsSync(mwOut) || !fs.readFileSync(mwOut).equals(mwBuf)) fs.writeFileSync(mwOut, mwBuf);
    mownSurface = { url: `courses/${c.slug}/mown-surface.json`, bytes: mwBuf.length, sha256: sha256(mwBuf) };
  }
  /* The surroundings record (geobuild/parse-osm-wide.mjs) rides beside the pack
     under the same rule: the town, the harbour and the skyline three kilometres
     out are scenery, and a change to them must not re-bind a v2 ground. */
  let surroundings = null;
  const srSrc = path.join(ROOT, c.build, 'surroundings.json');
  if (fs.existsSync(srSrc)) {
    const srBuf = fs.readFileSync(srSrc);
    const srOut = path.join(dir, 'surroundings.json');
    if (!fs.existsSync(srOut) || !fs.readFileSync(srOut).equals(srBuf)) fs.writeFileSync(srOut, srBuf);
    surroundings = { url: `courses/${c.slug}/surroundings.json`, bytes: srBuf.length, sha256: sha256(srBuf) };
  }
  return {
    slug: c.slug, name: c.name, club: c.club, title: c.title, tag: c.tag, boot: c.boot,
    /* Which build directory produced this course. The app ignores it; the gates
       need it, and they used to keep a SECOND copy of this mapping -- which no
       rule can derive (norrfallsviken comes from nvgkbuild, veckefjarden from
       geobuild) and which therefore silently went stale every time a course was
       added. The manifest is the pipelines' contract with the app, and which
       pipeline built a course is part of that contract. */
    build: c.build,
    par, holes: cardHoles.length, tees: { ...c.tees, def }, photos,
    scorecard: publishScorecard({ ...c, par, holes: cardHoles.length }, buf, dir),
    ...(c.overviewUrl ? { overviewUrl: c.overviewUrl } : {}),
    ...(c.status ? { status: c.status } : {}),
    ...(c.cardStatus ? { cardStatus: c.cardStatus } : {}),
    /* RELATIVE, with no leading slash: the manifest is data, and data does not
       get to know where the site is mounted. The app prefixes its own base
       (import.meta.env.BASE_URL), so the same manifest serves a domain root and
       a GitHub Pages subpath without being regenerated per host. */
    packUrl: `courses/${c.slug}/pack.bin`, bytes: buf.length, sha256: sha256(buf),
    ...(landcover ? { landcover } : {}),
    ...(mownSurface ? { mownSurface } : {}),
    ...(surroundings ? { surroundings } : {}),
  };
});

let manifest = { fmt: 1, courses: entries };
// A provenance correction can change the ground while leaving all GPK bytes identical.
async function keepBaked(entry, before) {
  const pub = path.join(ROOT, 'apps/golf/public');
  const read = file => JSON.parse(fs.readFileSync(path.join(pub, file), 'utf8'));
  const published = read('courses/v2-index.json').courses.find(c => c.slug === entry.slug);
  if (!published) return entry;
  const ground = read(published.manifest.url).groundManifest.sha256;
  // The startup packages hold the ground's chunks, never the pack (tools/build-startup-packs.mjs keys
  // them by the ground), so they stay while the ground does: dropped with a republished pack, the
  // prepared check failed until every course's startup was rebuilt (Johannesberg, 13 December).
  const startup = before.startup && read(before.startup.url).groundSha256 === ground ? before.startup : null;
  if (before.sha256 !== entry.sha256) return { ...entry, ...(startup ? { startup } : {}) };
  const revision = courseSourceRevisions(ROOT, [entry.slug])[entry.slug];
  return { ...entry, ...(startup ? { startup } : {}), ...await retainedPreparation(entry, before, ground, revision) };
}
if (only) {
  const previous = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  if (previous.fmt !== 1 || !Array.isArray(previous.courses) ||
      new Set(previous.courses.map(c => c.slug)).size !== previous.courses.length) throw new Error('Invalid existing course manifest');
  const found = previous.courses.some(c => c.slug === only);
  const refreshed = found ? await keepBaked(entries[0], previous.courses.find(c => c.slug === only)) : entries[0];
  manifest = { ...previous, courses: previous.courses.map(c => c.slug === only ? refreshed : c) };
  if (!found) manifest.courses.push(entries[0]);
}
fs.writeFileSync(OUT, JSON.stringify(manifest, null, 1) + '\n');
for (const e of entries)
  console.log(`${e.slug.padEnd(16)} par ${e.par}  ${String(e.tees.names.length)} tees  ${(e.bytes / 1024).toFixed(0).padStart(4)} KB  ${e.sha256.slice(0, 12)}…`);
console.log(`wrote ${path.relative(ROOT, OUT)}`);
