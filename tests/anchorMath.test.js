const test = require("node:test");
const assert = require("node:assert/strict");
const anchorMath = require("../AutoZoom/panel/logic/anchorMath.js");

test("normFromClick converts click coords to normalized 0..1", () => {
  const a = anchorMath.normFromClick(160, 45, 320, 180);
  assert.equal(a.x, 0.5);
  assert.equal(a.y, 0.25);
});

test("normFromClick clamps clicks outside the box", () => {
  const a = anchorMath.normFromClick(-10, 999, 320, 180);
  assert.equal(a.x, 0);
  assert.equal(a.y, 1);
});

test("normFromClick returns null for a zero-size box", () => {
  assert.equal(anchorMath.normFromClick(10, 10, 0, 0), null);
  assert.equal(anchorMath.normFromClick(10, 10, 320, 0), null);
});

test("snapCenter returns frame center", () => {
  assert.deepEqual(anchorMath.snapCenter(), { x: 0.5, y: 0.5 });
});

test("snapUpperThird returns horizontal center on the top third line", () => {
  const a = anchorMath.snapUpperThird();
  assert.equal(a.x, 0.5);
  assert.ok(Math.abs(a.y - 1 / 3) < 1e-9);
});

test("isValidAnchor accepts 0..1 pairs and rejects junk", () => {
  assert.equal(anchorMath.isValidAnchor({ x: 0.3, y: 0.7 }), true);
  assert.equal(anchorMath.isValidAnchor({ x: 1.2, y: 0.5 }), false);
  assert.equal(anchorMath.isValidAnchor({ x: "a", y: 0.5 }), false);
  assert.equal(anchorMath.isValidAnchor(null), false);
});
