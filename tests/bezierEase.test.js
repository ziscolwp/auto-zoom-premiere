const test = require("node:test");
const assert = require("node:assert/strict");
const bezierEase = require("../AutoZoom/panel/logic/bezierEase.js");

test("endpoints are exact", () => {
  assert.equal(bezierEase.ease(0.25, 0.1, 0.25, 1, 0), 0);
  assert.equal(bezierEase.ease(0.25, 0.1, 0.25, 1, 1), 1);
});

test("matches CSS ease reference at x=0.5", () => {
  // cubic-bezier(0.25, 0.1, 0.25, 1) — CSS "ease" — is ~0.8024 at x=0.5
  const y = bezierEase.ease(0.25, 0.1, 0.25, 1, 0.5);
  assert.ok(Math.abs(y - 0.8024) < 1e-3, `got ${y}`);
});

test("symmetric ease-in-out passes through (0.5, 0.5)", () => {
  const y = bezierEase.ease(0.42, 0, 0.58, 1, 0.5);
  assert.ok(Math.abs(y - 0.5) < 1e-6, `got ${y}`);
});

test("output is monotonically non-decreasing in x for valid handles", () => {
  let prev = -Infinity;
  for (let i = 0; i <= 100; i++) {
    const y = bezierEase.ease(0.19, 1, 0.22, 1, i / 100);
    assert.ok(y >= prev - 1e-9, `dip at i=${i}`);
    prev = y;
  }
});

test("toLUT has exact endpoints and requested length", () => {
  const lut = bezierEase.toLUT(0.19, 1, 0.22, 1, 101);
  assert.equal(lut.length, 101);
  assert.equal(lut[0], 0);
  assert.equal(lut[100], 1);
});

test("toLUT defaults to 101 samples", () => {
  assert.equal(bezierEase.toLUT(0.25, 0.1, 0.25, 1).length, 101);
});
