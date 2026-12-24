import assert from "node:assert/strict";
import fs from "node:fs";
import {
  screenQuad,
  projectiveMatrix,
  fitScreen,
} from "../src/opening/screen-portal.js";
const published = JSON.parse(
  fs.readFileSync(new URL("../public/opening/intro.json", import.meta.url)),
);
const track = { ...published.portal, start: 3 };
assert.equal(track.frames.length, 144);
const transform = (m, x, y) => [
  (m[0] * x + m[4] * y + m[12]) / (m[3] * x + m[7] * y + 1),
  (m[1] * x + m[5] * y + m[13]) / (m[3] * x + m[7] * y + 1),
];
for (const [w, h] of [
  [1280, 720],
  [1512, 771],
  [390, 844],
  [844, 390],
]) {
  for (let frame = 0; frame < 144; frame++) {
    const quad = fitScreen(
      screenQuad(track, 3 + frame / 24, w, h, 1280, 720),
      w,
      h,
    );
    const [bl, br, tr, tl] = quad;
    assert(
      Math.abs(
        (br[0] - bl[0] + tr[0] - tl[0]) /
          w /
          ((bl[1] - tl[1] + br[1] - tr[1]) / h) -
          1,
      ) < 0.01,
    );
    const m = projectiveMatrix(quad, w, h);
    assert(m?.every(Number.isFinite));
    const source = [
      [0, h],
      [w, h],
      [w, 0],
      [0, 0],
    ];
    source.forEach(([x, y], i) =>
      transform(m, x, y).forEach((p, axis) =>
        assert(Math.abs(p - quad[i][axis]) < 1e-6),
      ),
    );
    if (frame === 143)
      source.forEach((p, i) =>
        p.forEach((v, axis) => assert(Math.abs(v - quad[i][axis]) < 0.001)),
      );
  }
}
assert.equal(
  projectiveMatrix(
    [
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    1280,
    720,
  ),
  null,
);
console.log(
  "Portal projection: 576 viewport/frame cases, endpoint identity, and degenerate input pass.",
);
