/* THE CAMPUS'S DRAPED GROUND IS THE COURSE'S (15 December 2026).

   Veckefjärden's club model of September (geobuild/facilities) laid its own ground: sheets of gravel and paving
   draped 10 cm over the terrain (`groundContact`, fitted by fitGroundContact) for the clubhouse's dining terrace (S01),
   the three car parks (S04-S06), the entrance's island (S07) and the range's mat apron (S08). Until 15 December this
   file painted them dark grey (sRGB 0x575d5e-0x6b6d68, reviewed then against the 2024 photos), and they read as flat
   plates over the ground. The owner, looking at Ängsö's, asked for no such plate on any course
   (tools/ground-plates.mjs).

   So the sheets are not drawn. The course's own ground paints each outline as hard ground instead, with its grain,
   relief and winter, in both modes, as the phone map always did: the car parks from the pack's own parking lots (92-98%
   of each sheet), and the terrace, the island and the apron as hard standing from the model's own outlines
   (geobuild/reconcile.mjs, CAMPUS_GROUND). The parked cars stand on that ground (veckefjarden-parking.mjs), and what
   stands on the sheets (the mats, the flagpoles, the terrace's furniture) keeps its height over it. */
export const VECKEFJARDEN_DRAPED_GROUND = Object.freeze(['S01', 'S04', 'S05', 'S06', 'S07', 'S08']);

/** Take the draped ground sheets out of the campus, and only those: the ground-contact meshes of those sites. Returns
 * what it took, for the load report. */
export function hideVeckefjardenDrapedGround(root) {
  const meshes = [];
  root.traverse(mesh => {
    if (mesh.isMesh && mesh.userData?.groundContact === true && VECKEFJARDEN_DRAPED_GROUND.includes(mesh.userData.facilityId)) meshes.push(mesh);
  });
  const removed = [], materials = new Set();
  for (const mesh of meshes) {
    const index = mesh.geometry.index, triangles = (index ? index.count : mesh.geometry.getAttribute('position').count) / 3;
    removed.push({ facilityId: mesh.userData.facilityId, triangles });
    materials.add(mesh.material);
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  /* An imported material may also serve something kept (the foundation grey under walls). Dispose only those no mesh
     still references. */
  root.traverse(mesh => {
    if (mesh.isMesh) for (const material of [mesh.material].flat()) materials.delete(material);
  });
  for (const material of materials) material.dispose();
  return removed;
}
