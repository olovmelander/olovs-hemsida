/* THE CAMPUS'S DRAPED GROUND IS THE COURSE'S (15 December 2026).

   Ängsö's club buildings were modelled in Blender in September, before the course itself knew where its car parks,
   yards and paved ways were, and the model brought its own: sheets of gravel and paving draped 12 cm over the ground
   (S01 and S02, the car parks; S07, the service yard; the courtyard's and the range's paving). Detaljerad 3D drew
   them; Lätt 3D never did, and paints the course's own ground there. Until 15 December this file retoned the sheets
   from Blender's pale export to a dark grey (sRGB 0x64635c, 0x635b50 and 0x6c6d67, scaled to Veckefjärden's reviewed
   paving), and the owner, looking at the clubhouse in both modes, asked why the car parks and the gravel wore "a
   dark grey overlay", and then why there was an overlay at all. Measured on Lantmäteriet's 2025 photo, the car
   parks' gravel is a near neutral grey at 1.44-1.54 times the turf's luminance on the same sheet; the sheets
   rendered it at 1.1-1.3 times the lawn beside them, warm, and as one flat plate.

   The course has carried the same ground since: the hard-ground tracing of 14 December wrote the yards and ways
   into it, and reconcile.mjs writes every campus ground ring (S01, S02, S06, S07) into it as gravel hardstanding,
   which surface-features.mjs paints as the ground's own class in both modes, with its grain, mottle, relief and
   winter. So the sheets are not drawn: what lies 12 cm under them is the same outline in the course's own gravel,
   as on every other course and as the phone map draws it. The ground under every campus ground piece is the same
   1 m terrain the campus was built on (the September re-issue changed none of it), so the pads, grass insets,
   charging posts and mats that stand on the sheets stay seated. The raised decks (the kiosk's S05, the restaurant's
   railed S06) are structures, not ground, and keep their own materials. */
export const ANGSO_DRAPED_GROUND = Object.freeze(['campus_gravel', 'range_paving']);

/* Blender writes every material as "ANG MODEL 4 | <name>"; the sheet number
   moves whenever the file is re-exported, so match on the name itself. */
const profileName = material => (material?.name || '').replace(/^ANG MODEL\s*\d*\s*\|\s*/, '');

/** Take the draped ground sheets out of the campus, and only those: keyed on a `site` group, so a material an author
 * later reuses on a wall is untouched. Returns what it took, for the load report. */
export function hideAngsoDrapedGround(root) {
  const removed = [], meshes = [];
  for (const group of root.children ?? []) {
    if (group.userData?.kind !== 'site') continue;
    group.traverse(mesh => {
      if (mesh.isMesh && ANGSO_DRAPED_GROUND.includes(profileName(mesh.material))) meshes.push([group, mesh]);
    });
  }
  const materials = new Set();
  for (const [group, mesh] of meshes) {
    const index = mesh.geometry.index, triangles = (index ? index.count : mesh.geometry.getAttribute('position').count) / 3;
    removed.push({ facilityId: group.userData.facilityId ?? group.name, material: profileName(mesh.material), triangles });
    materials.add(mesh.material);
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  /* An imported material may also serve something kept. Dispose only those no mesh still references. */
  root.traverse(mesh => {
    if (mesh.isMesh) for (const material of [mesh.material].flat()) materials.delete(material);
  });
  for (const material of materials) material.dispose();
  return removed;
}
