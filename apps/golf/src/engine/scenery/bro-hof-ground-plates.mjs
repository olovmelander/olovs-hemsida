/* THE HALFWAY HOUSE'S COURTYARD IS THE COURSE'S GROUND (17 December 2026).

   Bro Hof's club model (brohofbuild/facilities/build_campus.py, halfway_stadium) laid the Stadium halfway house's
   courtyard as one flat stone sheet at 6.56 m over the whole 190 m² inside its garden walls, with sides down to
   4.6 m. The laser's ground there lies about 6.3 m and is not level, so the course's ground came up through the sheet
   in irregular patches, which the blind look of 17 December read as white blotches on the paving. It was declared a
   kept plinth on 15 December; it is the courtyard's paving, the plate the owner asked never to see
   (tools/ground-plates.mjs).

   So the sheet is not drawn. The course's ground paints the same outline as gravel hard standing
   (brohofbuild/mapping/layer-decisions.json, halfway-stadium-terrace), in both modes, and the map leaves the sheet out
   of the house (tools/bake-map-buildings.mjs hiddenPlates). The house's walls reach 1.6 m below its floor and the
   garden walls 0.6 m into the ground, so nothing is left standing on air. */
export const BRO_HOF_HIDDEN_PLATES = Object.freeze([
  Object.freeze({ facilityId: 'halfway-stadium', node: 'BroHof-HalfwayStadium-stone', material: 'stone' }),
]);

/* "BroHof | stone.001" -> "stone", as ground-plates.mjs reads an author's material name. */
const materialName = name => String(name ?? '').replace(/^.*[|/]\s*/, '').replace(/\.\d{3}$/, '').trim();

/** Take the hidden plates out of the campus, and only those. Returns what it took, for the load report. */
export function hideBroHofGroundPlates(root) {
  const meshes = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const owner = BRO_HOF_HIDDEN_PLATES.find(plate => (mesh.name === plate.node || mesh.parent?.name === plate.node)
      && [mesh.material].flat().every(material => materialName(material?.name) === plate.material));
    if (owner) meshes.push([mesh, owner]);
  });
  const removed = [], materials = new Set();
  for (const [mesh, { facilityId }] of meshes) {
    const index = mesh.geometry.index, triangles = (index ? index.count : mesh.geometry.getAttribute('position').count) / 3;
    removed.push({ facilityId, triangles });
    for (const material of [mesh.material].flat()) materials.add(material);
    mesh.removeFromParent();
    mesh.geometry.dispose();
  }
  /* The stone may also dress something kept (the castle halfway house's steps): dispose only what no mesh still uses. */
  root.traverse(mesh => {
    if (mesh.isMesh) for (const material of [mesh.material].flat()) materials.delete(material);
  });
  for (const material of materials) material.dispose();
  return removed;
}
