const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// transform.jsx is ES3 ExtendScript, which is valid Node JS. Evaluating it
// with a stub AZ exercises the real host math (buildKeyPlan, lutAt,
// sanitizeLUT) instead of a drifting mirror copy.
const AZ = { TICKS_PER_SECOND: 254016000000 };
const src = fs.readFileSync(
  path.join(__dirname, "../AutoZoom/host/transform.jsx"),
  "utf8"
);
new Function("AZ", "app", "qe", src)(AZ, undefined, undefined);

const FTK = 254016000000 / 30; // 30fps frame ticks

test("exposes buildKeyPlan, sanitizeLUT and MAX_BAKE_KEYS", () => {
  assert.equal(typeof AZ.buildKeyPlan, "function");
  assert.equal(typeof AZ.sanitizeLUT, "function");
  assert.ok(Number.isFinite(AZ.MAX_BAKE_KEYS) && AZ.MAX_BAKE_KEYS >= 100);
});

test("exact frame-multiple span: one key per frame, ends exactly at span end", () => {
  const plan = AZ.buildKeyPlan(10 * FTK, FTK, 600);
  assert.equal(plan.length, 11);
  assert.equal(plan[0], 0);
  assert.equal(plan[10], 10 * FTK);
  for (let i = 0; i < plan.length; i++) {
    assert.equal(plan[i] % FTK, 0, `key ${i} off frame boundary`);
  }
});

test("fractional span: frame-boundary keys plus one final key at exact end", () => {
  const duration = Math.round(10.6 * FTK);
  const plan = AZ.buildKeyPlan(duration, FTK, 600);
  assert.equal(plan[0], 0);
  assert.equal(plan[plan.length - 1], duration);
  assert.equal(plan[plan.length - 2], 10 * FTK);
  // all keys except the final one land on frame boundaries
  for (let i = 0; i < plan.length - 1; i++) {
    assert.equal(plan[i] % FTK, 0, `key ${i} off frame boundary`);
  }
});

test("keys are strictly increasing (no duplicate addKey times)", () => {
  const durations = [10 * FTK, Math.round(10.6 * FTK), Math.round(0.4 * FTK), FTK];
  for (const d of durations) {
    const plan = AZ.buildKeyPlan(d, FTK, 600);
    for (let i = 1; i < plan.length; i++) {
      assert.ok(plan[i] > plan[i - 1], `duplicate/backwards key at ${i} for duration ${d}`);
    }
  }
});

test("sub-frame span still produces a start and end key", () => {
  const duration = Math.round(0.4 * FTK);
  const plan = AZ.buildKeyPlan(duration, FTK, 600);
  assert.deepEqual(plan, [0, duration]);
});

test("long spans are capped via stride, keep frame boundaries and exact end", () => {
  const frames = 18000; // 10 min at 30fps
  const plan = AZ.buildKeyPlan(frames * FTK, FTK, 600);
  assert.ok(plan.length <= 601, `plan too big: ${plan.length}`);
  assert.equal(plan[0], 0);
  assert.equal(plan[plan.length - 1], frames * FTK);
  for (let i = 0; i < plan.length; i++) {
    assert.equal(plan[i] % FTK, 0, `key ${i} off frame boundary`);
  }
});

test("lutAt: endpoints, interior lerp, and clamping", () => {
  const lut = [0, 0.5, 1];
  assert.equal(AZ.lutAt(lut, 0), 0);
  assert.equal(AZ.lutAt(lut, 1), 1);
  assert.equal(AZ.lutAt(lut, 0.25), 0.25);
  assert.equal(AZ.lutAt(lut, -5), 0);
  assert.equal(AZ.lutAt(lut, 5), 1);
});

test("sanitizeLUT accepts clean arrays and coerces numeric strings", () => {
  assert.deepEqual(AZ.sanitizeLUT([0, 0.5, 1]), [0, 0.5, 1]);
  assert.deepEqual(AZ.sanitizeLUT(["0", "0.5", "1"]), [0, 0.5, 1]);
});

test("sanitizeLUT rejects garbage", () => {
  assert.equal(AZ.sanitizeLUT(null), null);
  assert.equal(AZ.sanitizeLUT(undefined), null);
  assert.equal(AZ.sanitizeLUT([]), null);
  assert.equal(AZ.sanitizeLUT([0.5]), null);
  assert.equal(AZ.sanitizeLUT([0, NaN, 1]), null);
  assert.equal(AZ.sanitizeLUT([0, "abc", 1]), null);
  assert.equal(AZ.sanitizeLUT("not an array"), null);
});
