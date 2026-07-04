const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// adjustmentLayer.jsx is ES3 ExtendScript, which is valid Node JS. Evaluating
// it with stub globals exercises the real mark set/verify helpers against
// fake project items that mimic the API quirks of different Premiere builds.
const TPS = 254016000000;
const AZ = { TICKS_PER_SECOND: TPS };
function Time() { this.ticks = "0"; }
const src = fs.readFileSync(
  path.join(__dirname, "../AutoZoom/host/adjustmentLayer.jsx"),
  "utf8"
);
new Function("AZ", "app", "qe", "Time", "ProjectItemType", src)(
  AZ, undefined, undefined, Time, { BIN: 2, ROOT: 3 }
);

// Accepts any of the encodings trySetItemInOut may use.
function toTicks(v) {
  if (v && typeof v === "object" && v.ticks !== undefined) return Number(v.ticks);
  if (typeof v === "string") return Number(v);
  return v * TPS;
}

// Fake project item. strictOrder mimics builds that reject an in point set
// past the current out point (and an out point before the current in point).
function fakeItem({ inTicks = 0, outTicks = 30 * TPS, strictOrder = false } = {}) {
  const state = { in: inTicks, out: outTicks };
  return {
    state,
    getInPoint() { return { ticks: String(state.in) }; },
    getOutPoint() { return { ticks: String(state.out) }; },
    setInPoint(v) {
      const t = toTicks(v);
      if (strictOrder && t > state.out) throw new Error("in past out");
      state.in = t;
    },
    setOutPoint(v) {
      const t = toTicks(v);
      if (strictOrder && t < state.in) throw new Error("out before in");
      state.out = t;
    },
  };
}

test("itemInOutTicks reads marks and returns null when unsupported", () => {
  const item = fakeItem({ inTicks: TPS, outTicks: 5 * TPS });
  assert.deepEqual(AZ.itemInOutTicks(item), { inTicks: TPS, outTicks: 5 * TPS });
  assert.equal(AZ.itemInOutTicks({}), null);
});

test("trySetItemInOut shrinks marks and verifies the write", () => {
  const item = fakeItem();
  assert.equal(AZ.trySetItemInOut(item, 0, 5 * TPS), true);
  assert.equal(item.state.in, 0);
  assert.equal(item.state.out, 5 * TPS);
});

test("restore with in > current out succeeds on strict-order builds", () => {
  // Trimmed to [0, 5s]; original marks were [10s, 40s]. Setting the in point
  // first would put it past the current out point - the helper must recover
  // by setting the out point first.
  const item = fakeItem({ inTicks: 0, outTicks: 5 * TPS, strictOrder: true });
  assert.equal(AZ.trySetItemInOut(item, 10 * TPS, 40 * TPS), true);
  assert.equal(item.state.in, 10 * TPS);
  assert.equal(item.state.out, 40 * TPS);
});

test("trySetItemInOut returns false when the item rejects every encoding", () => {
  const broken = {
    getInPoint() { return { ticks: "0" }; },
    getOutPoint() { return { ticks: String(30 * TPS) }; },
    setInPoint() { throw new Error("unsupported"); },
    setOutPoint() { throw new Error("unsupported"); },
  };
  assert.equal(AZ.trySetItemInOut(broken, 0, 5 * TPS), false);
});

test("trySetItemInOut works on builds that only accept seconds numbers", () => {
  const item = fakeItem();
  const secondsOnly = {
    getInPoint: item.getInPoint,
    getOutPoint: item.getOutPoint,
    setInPoint(v, mt) {
      if (typeof v !== "number") throw new Error("wrong type");
      item.setInPoint(v, mt);
    },
    setOutPoint(v, mt) {
      if (typeof v !== "number") throw new Error("wrong type");
      item.setOutPoint(v, mt);
    },
  };
  assert.equal(AZ.trySetItemInOut(secondsOnly, 0, 5 * TPS), true);
  assert.equal(item.state.out, 5 * TPS);
});
