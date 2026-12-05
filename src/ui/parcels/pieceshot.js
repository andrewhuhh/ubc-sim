// A piece as Parcels shows it in a thumbnail: the garment model scaled to fit and the camera view. Shared by the game
// (main.js, parcels.js) and the thumbnail bake (tools/bake-thumbs.mjs), so baked and live thumbnails frame alike.

/** Scales a pieceModel result so its largest side is at most 0.55 m. Returns it. */
export function fitPiece(m) {
  m?.children[0].scale.setScalar(Math.min(1, 0.55 / Math.max(...m.userData.size.toArray())));
  return m;
}

/** The thumbnail view of a piece: three-quarter front, or from behind for a bag. */
export const pieceView = (p) => ({ yaw: 0.5, elev: 0.22, pad: 1.08, back: p.slot === 'bag' });
