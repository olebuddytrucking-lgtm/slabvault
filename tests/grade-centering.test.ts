import { test } from "node:test";
import assert from "node:assert/strict";
import { borderSplit, centeringCap, computeCentering, maxGradeFor, normalizeHandles, type CardHandles } from "../lib/grading/centering";
import { FRONT_CENTERING, FRONT_CENTERING_FLOOR } from "../config/centering";
import { detectHandles, defaultHandles } from "../lib/grading/edge-detect";
import { assessPhoto, glareFraction, laplacianVariance } from "../lib/grading/image-quality";

const H = (o: [number, number, number, number], i: [number, number, number, number]): CardHandles => ({
  outer: { left: o[0], top: o[1], right: o[2], bottom: o[3] },
  inner: { left: i[0], top: i[1], right: i[2], bottom: i[3] },
});

test("perfect centering is 50/50 and allows a 10", () => {
  const c = computeCentering(H([0.1, 0.1, 0.9, 0.9], [0.15, 0.15, 0.85, 0.85]), "front");
  assert.equal(c.lrLabel, "50/50");
  assert.equal(c.tbLabel, "50/50");
  assert.equal(c.maxGrade, 10);
});

test("60/40 left-right caps the front at 9; 66/34 caps at 7", () => {
  // left border 0.06, right border 0.04 → 60/40
  const a = computeCentering(H([0.1, 0.1, 0.9, 0.9], [0.16, 0.15, 0.86, 0.85]), "front");
  assert.equal(a.lrLabel, "60/40");
  assert.equal(a.maxGrade, 9);
  // 0.066 vs 0.034 → 66/34
  const b = computeCentering(H([0.1, 0.1, 0.9, 0.9], [0.166, 0.15, 0.866, 0.85]), "front");
  assert.equal(b.lrLabel, "66/34");
  assert.equal(b.maxGrade, 7);
});

test("worse axis decides: 52/48 L/R but 65/35 T/B → 8", () => {
  const c = computeCentering(H([0, 0, 1, 1], [0.052, 0.065, 0.952, 0.965]), "front");
  assert.equal(c.worstPct, 65);
  assert.equal(c.maxGrade, 8);
});

test("table boundaries are inclusive and floor applies past the table", () => {
  assert.equal(maxGradeFor(55, FRONT_CENTERING, FRONT_CENTERING_FLOOR), 10);
  assert.equal(maxGradeFor(56, FRONT_CENTERING, FRONT_CENTERING_FLOOR), 9);
  assert.equal(maxGradeFor(97, FRONT_CENTERING, FRONT_CENTERING_FLOOR), FRONT_CENTERING_FLOOR);
});

test("back is judged more loosely (70/30 back still allows 10)", () => {
  const back = computeCentering(H([0, 0, 1, 1], [0.07, 0.05, 0.97, 0.95]), "back");
  assert.equal(back.lrLabel, "70/30");
  assert.equal(back.maxGrade, 10);
});

test("missing back photo: cap comes from the front only", () => {
  const front = computeCentering(H([0.1, 0.1, 0.9, 0.9], [0.16, 0.15, 0.86, 0.85]), "front");
  assert.equal(centeringCap(front, null), 9);
  const badBack = computeCentering(H([0, 0, 1, 1], [0.095, 0.05, 0.995, 0.95]), "back");
  assert.equal(centeringCap(front, badBack), 8);
});

test("zero / inverted borders don't crash: zero borders → 50/50, inner clamped inside outer", () => {
  assert.deepEqual(borderSplit(0, 0), [50, 50]);
  assert.deepEqual(borderSplit(-1, 2), [0, 100]);
  const n = normalizeHandles(H([0.9, 0.9, 0.1, 0.1], [0.0, 0.0, 1, 1]));
  assert.ok(n.outer.left < n.outer.right && n.inner.left >= n.outer.left && n.inner.right <= n.outer.right);
});

/** Synthetic photo: dark background, light card, darker artwork panel inside the border. */
function synthCard(w: number, h: number, outer: [number, number, number, number], inner: [number, number, number, number]) {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const inO = x >= outer[0] && x < outer[2] && y >= outer[1] && y < outer[3];
      const inI = x >= inner[0] && x < inner[2] && y >= inner[1] && y < inner[3];
      data[y * w + x] = inI ? 90 + ((x * 7 + y * 13) % 40) : inO ? 225 : 20;
    }
  return { data, width: w, height: h };
}

test("edge detection pre-fills handles near the real edges", () => {
  const img = synthCard(250, 350, [20, 20, 230, 330], [38, 34, 216, 316]);
  const h = detectHandles(img);
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02;
  assert.ok(near(h.outer.left, 20 / 250), `outer.left ${h.outer.left}`);
  assert.ok(near(h.outer.right, 230 / 250), `outer.right ${h.outer.right}`);
  assert.ok(near(h.inner.left, 38 / 250), `inner.left ${h.inner.left}`);
  assert.ok(near(h.inner.bottom, 316 / 350), `inner.bottom ${h.inner.bottom}`);
});

test("edge detection falls back to the guide frame on a blank photo", () => {
  const blank = { data: new Uint8Array(100 * 140).fill(128), width: 100, height: 140 };
  assert.deepEqual(detectHandles(blank), defaultHandles());
});

test("photo checks: glare, blur and a good photo", () => {
  const glare = synthCard(200, 280, [10, 10, 190, 270], [25, 25, 175, 255]);
  for (let i = 0; i < glare.data.length * 0.1; i++) glare.data[i] = 255;
  assert.ok(glareFraction(glare) > 0.05);
  assert.equal(assessPhoto(glare), "glare");
  const flat = { data: new Uint8Array(200 * 280).fill(120), width: 200, height: 280 };
  assert.equal(laplacianVariance(flat), 0);
  assert.equal(assessPhoto(flat), "blurry");
  assert.equal(assessPhoto(synthCard(200, 280, [10, 10, 190, 270], [25, 25, 175, 255])), null);
});
