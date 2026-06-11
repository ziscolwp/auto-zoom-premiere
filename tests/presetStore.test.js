const test = require("node:test");
const assert = require("node:assert/strict");
const presetStore = require("../AutoZoom/panel/logic/presetStore.js");

test("defaults are 110/120/135/150", () => {
  assert.deepEqual(
    presetStore.defaults().map((p) => p.scale),
    [110, 120, 135, 150]
  );
});

test("every preset has id, label, scale", () => {
  for (const p of presetStore.defaults()) {
    assert.equal(typeof p.id, "string");
    assert.equal(p.label, p.scale + "%");
    assert.equal(typeof p.scale, "number");
  }
});

test("addPreset appends a valid preset without mutating input", () => {
  const before = presetStore.defaults();
  const after = presetStore.addPreset(before, 200);
  assert.equal(after.length, before.length + 1);
  assert.equal(after[after.length - 1].scale, 200);
  assert.equal(before.length, 4);
});

test("addPreset rejects non-numbers, out-of-range, and duplicates", () => {
  const list = presetStore.defaults();
  assert.throws(() => presetStore.addPreset(list, "big"), /number/i);
  assert.throws(() => presetStore.addPreset(list, 0), /between/i);
  assert.throws(() => presetStore.addPreset(list, 2000), /between/i);
  assert.throws(() => presetStore.addPreset(list, 120), /exists/i);
});

test("removePreset drops by id and leaves others", () => {
  const list = presetStore.defaults();
  const after = presetStore.removePreset(list, list[1].id);
  assert.deepEqual(after.map((p) => p.scale), [110, 135, 150]);
});
