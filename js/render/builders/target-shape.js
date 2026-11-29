// IPSC cardboard target shapes, origin bottom-centre, in centimetres on each style's own grid.
// Shared by the card geometry and the printed card texture.
//
// - classic: the octagonal IPSC Target without a head, 45 × 57 cm, and the IPSC Mini Target,
//   30 × 37.5 cm, which has its own drawing (close to, but not exactly, 2/3 of the full one). Both
//   from the official IPSC diagrams (ipsc.org, Rules → Diagrams).
// - head:    the tall target with a head, 46 × 76 cm (18 × 30 in; mini about 31 × 51 cm, scaled).
// Zones are polygons (A, C) printed as darker outlines with their letters; the outline is D.
export const STYLES = Object.freeze({
  classic: {
    grid: { w: 45, h: 57 },
    // 15 cm flats top and bottom, 19 cm bevels out to the full 45 cm width, 19 cm straight sides.
    outline: [[-7.5, 0], [7.5, 0], [22.5, 19], [22.5, 38], [7.5, 57], [-7.5, 57], [-22.5, 38], [-22.5, 19]],
    zones: [
      [[-2.5, 22], [2.5, 22], [7.5, 29.5], [7.5, 38], [2.5, 54.5], [-2.5, 54.5], [-7.5, 38], [-7.5, 29.5]],
      [[-5, 12], [5, 12], [15, 23.5], [15, 38], [7.5, 57], [-7.5, 57], [-15, 38], [-15, 23.5]],
    ],
    letters: [["A", 0, 36], ["C", -11.25, 36], ["C", 11.25, 36], ["D", -18.75, 36], ["D", 18.75, 36]],
    mini: {
      grid: { w: 30, h: 37.5 },
      outline: [[-5, 0], [5, 0], [15, 12.5], [15, 25], [5, 37.5], [-5, 37.5], [-15, 25], [-15, 12.5]],
      zones: [
        [[-2, 14.5], [2, 14.5], [5, 19.5], [5, 25], [2, 36], [-2, 36], [-5, 25], [-5, 19.5]],
        [[-3.5, 7.5], [3.5, 7.5], [10, 15.5], [10, 25], [5, 37.5], [-5, 37.5], [-10, 25], [-10, 15.5]],
      ],
      letters: [["A", 0, 23.5], ["C", -7.5, 23.5], ["C", 7.5, 23.5], ["D", -12.5, 23.5], ["D", 12.5, 23.5]],
    },
  },
  head: {
    grid: { w: 46, h: 76 },
    outline: [[-9.5, 0], [9.5, 0], [23, 14], [23, 55], [16, 62], [7.5, 62], [7.5, 76], [-7.5, 76], [-7.5, 62], [-16, 62], [-23, 55], [-23, 14]],
    zones: [
      [[-7.5, 27], [7.5, 27], [7.5, 55], [-7.5, 55]],
      [[-5, 68], [5, 68], [5, 73.5], [-5, 73.5]],
      [[-9.5, 12.5], [9.5, 12.5], [14.5, 26], [14.5, 57], [9.5, 60], [-9.5, 60], [-14.5, 57], [-14.5, 26]],
    ],
    letters: [["A", 0, 40], ["A", 0, 70.5], ["C", -12, 40], ["C", 12, 40], ["D", -19.5, 40], ["D", 19.5, 40]],
  },
});

/** The drawing for a style and size: the mini's own drawing where it has one, else the full one (scaled to the card). */
export const shapeFor = (style, mini) => (mini && STYLES[style].mini) || STYLES[style];

/** The part of an outline at or below height `cut` (a hard cover over the lower part of a card). */
export function lowerPart(outline, cut) {
  const out = [], below = ([, y]) => y <= cut;
  const at = ([x1, y1], [x2, y2]) => [x1 + ((x2 - x1) * (cut - y1)) / (y2 - y1), cut];
  const add = (p) => { const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p); };
  outline.forEach((cur, i) => {
    const prev = outline[(i + outline.length - 1) % outline.length];
    if (below(cur) !== below(prev)) add(at(prev, cur));
    if (below(cur)) add(cur);
  });
  const [f, l] = [out[0], out[out.length - 1]];
  if (out.length > 1 && f[0] === l[0] && f[1] === l[1]) out.pop();
  return out;
}

/** The style's outline, kept for older code that imported OUTLINE (the classic shape). */
export const OUTLINE = STYLES.classic.outline;

/**
 * How the printed canvas lies on a card's face ({ repeat, offset } for a texture, in card metres).
 * The face points toward −z (toward the shooter); seen from there, +x (the shooter's left) is on
 * the left of the picture, so x = +w/2 takes the canvas's left edge (u = 0) and the letters read
 * the right way round.
 */
export function cardFaceMapping(size) {
  return { repeat: [-1 / size.w, 1 / size.h], offset: [0.5, 0] };
}
