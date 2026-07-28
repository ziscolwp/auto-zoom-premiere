const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// selection.jsx is ES3 ExtendScript, which is valid Node JS. Evaluating it
// against a stubbed Premiere `app` exercises the real host code instead of a
// drifting mirror copy.
const src = fs.readFileSync(
  path.join(__dirname, "../AutoZoom/host/selection.jsx"),
  "utf8"
);

const TICKS_PER_SECOND = 254016000000;

function makeApp(sequence) {
  return { project: { activeSequence: sequence } };
}

function makeSequence(trackNames, selection) {
  const videoTracks = trackNames.map((name) => ({ name }));
  videoTracks.numTracks = trackNames.length;
  return {
    videoTracks: videoTracks,
    frameSizeHorizontal: 1920,
    frameSizeVertical: 1080,
    getSelection: () => selection,
  };
}

function clip(startSeconds, endSeconds) {
  return {
    mediaType: "Video",
    start: { ticks: String(startSeconds * TICKS_PER_SECOND) },
    end: { ticks: String(endSeconds * TICKS_PER_SECOND) },
  };
}

function getSelectionInfo(sequence) {
  const AZ = { TICKS_PER_SECOND, api: {} };
  new Function("AZ", "app", "qe", src)(AZ, makeApp(sequence), undefined);
  return AZ.api.getSelectionInfo();
}

test("lists the sequence's video tracks when clips are selected", () => {
  const info = getSelectionInfo(
    makeSequence(["", "Titles"], [clip(1, 3)])
  );
  assert.equal(info.clipCount, 1);
  assert.equal(info.hasSelection, true);
  assert.deepEqual(info.tracks, [
    { index: 0, name: "V1" },
    { index: 1, name: "Titles" },
  ]);
  assert.equal(info.spanSeconds, 2);
});

test("still lists tracks when nothing is selected", () => {
  const info = getSelectionInfo(makeSequence(["", "", ""], []));
  assert.equal(info.clipCount, 0);
  assert.equal(info.hasSelection, false);
  assert.deepEqual(info.tracks, [
    { index: 0, name: "V1" },
    { index: 1, name: "V2" },
    { index: 2, name: "V3" },
  ]);
  assert.equal(info.spanStartTicks, null);
  assert.equal(info.spanEndTicks, null);
  assert.equal(info.spanSeconds, 0);
  assert.equal(typeof info.message, "string");
});

test("ignores non-video selections but keeps the track list", () => {
  const audio = { mediaType: "Audio", start: { ticks: "0" }, end: { ticks: "1" } };
  const info = getSelectionInfo(makeSequence(["V1"], [audio]));
  assert.equal(info.clipCount, 0);
  assert.equal(info.hasSelection, false);
  assert.deepEqual(info.tracks, [{ index: 0, name: "V1" }]);
});

test("reports the playhead when the build exposes it", () => {
  const seq = makeSequence(["V1"], [clip(1, 3)]);
  seq.getPlayerPosition = () => ({ ticks: String(2 * TICKS_PER_SECOND) });
  assert.equal(getSelectionInfo(seq).playheadTicks, String(2 * TICKS_PER_SECOND));
});

test("reports a null playhead rather than throwing on builds without it", () => {
  const seq = makeSequence(["V1"], [clip(1, 3)]);
  seq.getPlayerPosition = () => { throw new Error("no such method"); };
  assert.equal(getSelectionInfo(seq).playheadTicks, null);
  assert.equal(getSelectionInfo(makeSequence(["V1"], [clip(1, 3)])).playheadTicks, null);
});

test("throws when no sequence is open", () => {
  const AZ = { TICKS_PER_SECOND, api: {} };
  new Function("AZ", "app", "qe", src)(AZ, makeApp(null), undefined);
  assert.throws(() => AZ.api.getSelectionInfo(), /sequence/i);
});
