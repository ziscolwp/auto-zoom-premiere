const test = require("node:test");
const assert = require("node:assert/strict");
const styleStore = require("../AutoZoom/panel/logic/styleStore.js");

const valid = () => ({
  label: "Punch",
  type: "in",
  scale: 130,
  curveId: "punch",
  blur: true,
  range: { mode: "clip", seconds: 0.5 },
});

test("defaults are a non-empty list of valid styles with unique ids", () => {
  const list = styleStore.defaults();
  assert.ok(list.length > 0);
  const ids = new Set(list.map((s) => s.id));
  assert.equal(ids.size, list.length);
  for (const s of list) styleStore.validate(s);
});

test("addStyle appends with a fresh id and leaves the input untouched", () => {
  const list = styleStore.defaults();
  const next = styleStore.addStyle(list, valid());
  assert.equal(next.length, list.length + 1);
  assert.equal(list.length, styleStore.defaults().length);
  assert.ok(next[next.length - 1].id);
  assert.ok(!list.some((s) => s.id === next[next.length - 1].id));
});

test("addStyle keeps the label it was given", () => {
  const [added] = styleStore.addStyle([], { ...valid(), label: "Punch 130%" });
  assert.equal(added.label, "Punch 130%");
});

test("addStyle names an unlabelled style after what it does", () => {
  const style = { ...valid(), label: "  " };
  const [added] = styleStore.addStyle([], style);
  assert.match(added.label, /130/);
});

test("validate rejects bad type, scale, range mode, and duration", () => {
  assert.throws(() => styleStore.validate({ ...valid(), type: "sideways" }), /type/i);
  assert.throws(() => styleStore.validate({ ...valid(), scale: 0 }), /between/i);
  assert.throws(() => styleStore.validate({ ...valid(), scale: "120" }), /number/i);
  assert.throws(
    () => styleStore.validate({ ...valid(), range: { mode: "wat", seconds: 1 } }),
    /range/i
  );
  assert.throws(
    () => styleStore.validate({ ...valid(), range: { mode: "playhead", seconds: 0 } }),
    /duration/i
  );
});

test("removeStyle drops by id and leaves the rest in order", () => {
  const list = styleStore.defaults();
  const target = list[1].id;
  const next = styleStore.removeStyle(list, target);
  assert.equal(next.length, list.length - 1);
  assert.ok(!next.some((s) => s.id === target));
  assert.deepEqual(next.map((s) => s.id), list.filter((s) => s.id !== target).map((s) => s.id));
});

test("sanitize keeps good stored styles and drops corrupt ones", () => {
  const stored = [
    { id: "a", ...valid() },
    { id: "b", ...valid(), scale: 99999 },
    "not an object",
    { id: "c", ...valid(), type: "out" },
  ];
  const clean = styleStore.sanitize(stored);
  assert.deepEqual(clean.map((s) => s.id), ["a", "c"]);
});

test("sanitize falls back to defaults when nothing survives", () => {
  assert.deepEqual(styleStore.sanitize(null), styleStore.defaults());
  assert.deepEqual(styleStore.sanitize([]), styleStore.defaults());
  assert.deepEqual(styleStore.sanitize(["junk"]), styleStore.defaults());
});

test("sanitize backfills range on styles saved before ranges existed", () => {
  const legacy = { id: "old", label: "Old", type: "in", scale: 120, curveId: "punch", blur: true };
  const [clean] = styleStore.sanitize([legacy]);
  assert.deepEqual(clean.range, { mode: "clip", seconds: 0.5 });
});

test("describe reads as what the style does, not as stored fields", () => {
  assert.equal(styleStore.describe({ ...valid(), type: "in", scale: 130 }), "100 → 130%");
  assert.equal(styleStore.describe({ ...valid(), type: "out", scale: 130 }), "130 → 100%");
  assert.equal(styleStore.describe({ ...valid(), type: "static", scale: 130 }), "130% held");
});
