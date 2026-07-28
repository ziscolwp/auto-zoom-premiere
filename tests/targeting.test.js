const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// targeting.jsx is ES3 ExtendScript, which is valid Node JS. Evaluating the
// real host source keeps these tests honest instead of testing a mirror copy.
const src = fs.readFileSync(
  path.join(__dirname, "../AutoZoom/host/targeting.jsx"),
  "utf8"
);

const TICKS_PER_SECOND = 254016000000;
const FRAME = TICKS_PER_SECOND / 30;

function load() {
  const AZ = { TICKS_PER_SECOND, api: {} };
  new Function("AZ", "app", "qe", src)(AZ, undefined, undefined);
  return AZ;
}

const AZ = load();
const secs = (n) => n * TICKS_PER_SECOND;

// --- chooseTrack ------------------------------------------------------------

test("chooseTrack takes the lowest free track at or above the floor", () => {
  const ranges = [
    [{ start: secs(0), end: secs(10) }], // V1 busy
    [], // V2 free
    [], // V3 free
  ];
  assert.equal(AZ.chooseTrack(ranges, 0, secs(1), secs(3)), 1);
  assert.equal(AZ.chooseTrack(ranges, 2, secs(1), secs(3)), 2);
});

test("chooseTrack skips tracks whose clips overlap the span", () => {
  const ranges = [
    [], // V1 free but below the floor
    [{ start: secs(2), end: secs(4) }], // overlaps
    [{ start: secs(8), end: secs(9) }], // clear of the span
  ];
  assert.equal(AZ.chooseTrack(ranges, 1, secs(1), secs(3)), 2);
});

test("chooseTrack treats touching clips as free, not overlapping", () => {
  const ranges = [[{ start: secs(0), end: secs(1) }, { start: secs(3), end: secs(5) }]];
  assert.equal(AZ.chooseTrack(ranges, 0, secs(1), secs(3)), 0);
});

test("chooseTrack returns -1 when every track above the floor is busy", () => {
  const ranges = [[], [{ start: secs(0), end: secs(9) }]];
  assert.equal(AZ.chooseTrack(ranges, 1, secs(1), secs(3)), -1);
});

// --- resolveSpan ------------------------------------------------------------

test("clip mode covers the whole selection and ignores the playhead", () => {
  const span = AZ.resolveSpan(
    { mode: "clip", seconds: 0.5 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(3),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(2), endTicks: secs(6) });
});

test("playhead mode starts at the playhead and runs for the style duration", () => {
  const span = AZ.resolveSpan(
    { mode: "playhead", seconds: 1 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(3),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(3), endTicks: secs(4) });
});

test("playhead mode never runs past the end of the selection", () => {
  const span = AZ.resolveSpan(
    { mode: "playhead", seconds: 5 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(3),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(3), endTicks: secs(6) });
});

test("a playhead outside the selection is pulled back inside it", () => {
  const before = AZ.resolveSpan(
    { mode: "playhead", seconds: 1 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(0),
    FRAME
  );
  assert.deepEqual(before, { startTicks: secs(2), endTicks: secs(3) });

  const after = AZ.resolveSpan(
    { mode: "playhead", seconds: 1 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(99),
    FRAME
  );
  assert.deepEqual(after, { startTicks: secs(5), endTicks: secs(6) });
});

test("centered mode puts the playhead in the middle of the span", () => {
  const span = AZ.resolveSpan(
    { mode: "centered", seconds: 2 },
    { startTicks: secs(0), endTicks: secs(10) },
    secs(5),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(4), endTicks: secs(6) });
});

test("centered mode clamps into the selection instead of hanging off the front", () => {
  const span = AZ.resolveSpan(
    { mode: "centered", seconds: 2 },
    { startTicks: secs(0), endTicks: secs(10) },
    secs(0),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(0), endTicks: secs(2) });
});

test("a duration longer than the selection falls back to the whole selection", () => {
  const span = AZ.resolveSpan(
    { mode: "centered", seconds: 30 },
    { startTicks: secs(2), endTicks: secs(6) },
    secs(4),
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(2), endTicks: secs(6) });
});

test("spans shorter than two frames are refused, not silently applied", () => {
  assert.throws(
    () =>
      AZ.resolveSpan(
        { mode: "clip", seconds: 0.5 },
        { startTicks: secs(2), endTicks: secs(2) + FRAME },
        secs(2),
        FRAME
      ),
    /too short/i
  );
});

test("an unusable playhead falls back to the selection start, not NaN", () => {
  const span = AZ.resolveSpan(
    { mode: "playhead", seconds: 1 },
    { startTicks: secs(2), endTicks: secs(6) },
    null,
    FRAME
  );
  assert.deepEqual(span, { startTicks: secs(2), endTicks: secs(3) });
});

test("spans land on whole ticks so keyframes can't drift subframe", () => {
  const span = AZ.resolveSpan(
    { mode: "centered", seconds: 0.333 },
    { startTicks: secs(2) + 7, endTicks: secs(6) },
    secs(3) + 3,
    FRAME
  );
  assert.equal(span.startTicks, Math.round(span.startTicks));
  assert.equal(span.endTicks, Math.round(span.endTicks));
});
