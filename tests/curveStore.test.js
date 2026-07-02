const test = require("node:test");
const assert = require("node:assert/strict");
const curveStore = require("../AutoZoom/panel/logic/curveStore.js");

test("defaults start with linear and are all builtin", () => {
  const d = curveStore.defaults();
  assert.equal(d[0].id, "linear");
  assert.ok(d.length >= 5);
  for (const c of d) {
    assert.equal(typeof c.id, "string");
    assert.equal(typeof c.label, "string");
    assert.equal(c.params.length, 4);
    assert.equal(c.builtin, true);
  }
});

test("addPreset appends custom curve without mutating input", () => {
  const before = curveStore.defaults();
  const after = curveStore.addPreset(before, "My Zoom", [0.2, 0.8, 0.3, 1]);
  assert.equal(after.length, before.length + 1);
  const added = after[after.length - 1];
  assert.equal(added.label, "My Zoom");
  assert.deepEqual(added.params, [0.2, 0.8, 0.3, 1]);
  assert.equal(added.builtin, false);
  assert.equal(before.length, curveStore.defaults().length);
});

test("addPreset auto-names when label is empty", () => {
  let list = curveStore.defaults();
  list = curveStore.addPreset(list, "", [0.2, 0.8, 0.3, 1]);
  list = curveStore.addPreset(list, null, [0.1, 0.5, 0.4, 1]);
  assert.equal(list[list.length - 2].label, "Custom 1");
  assert.equal(list[list.length - 1].label, "Custom 2");
});

test("addPreset validates params", () => {
  const list = curveStore.defaults();
  assert.throws(() => curveStore.addPreset(list, "bad", [0.2, 0.8]), /params/i);
  assert.throws(() => curveStore.addPreset(list, "bad", [2, 0, 0.5, 1]), /0 and 1/i);
  assert.throws(() => curveStore.addPreset(list, "bad", [0.1, NaN, 0.5, 1]), /number/i);
});

test("removePreset drops custom but refuses builtin", () => {
  let list = curveStore.defaults();
  list = curveStore.addPreset(list, "Gone", [0.2, 0.8, 0.3, 1]);
  const id = list[list.length - 1].id;
  assert.equal(curveStore.removePreset(list, id).length, list.length - 1);
  assert.throws(() => curveStore.removePreset(list, "linear"), /built-in/i);
});
