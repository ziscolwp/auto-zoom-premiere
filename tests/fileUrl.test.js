const test = require("node:test");
const assert = require("node:assert/strict");
const fileUrl = require("../AutoZoom/panel/logic/fileUrl.js");

test("converts a macOS absolute path", () => {
  assert.equal(
    fileUrl.fromPath("/private/var/folders/T/az_frame_1.png"),
    "file:///private/var/folders/T/az_frame_1.png"
  );
});

test("converts a Windows backslash path with a drive letter", () => {
  assert.equal(
    fileUrl.fromPath("C:\\Users\\Friend\\AppData\\Local\\Temp\\az_frame_1.png"),
    "file:///C:/Users/Friend/AppData/Local/Temp/az_frame_1.png"
  );
});

test("converts a Windows path that already uses forward slashes", () => {
  assert.equal(
    fileUrl.fromPath("C:/Users/Friend/Temp/az_frame_1.png"),
    "file:///C:/Users/Friend/Temp/az_frame_1.png"
  );
});

test("percent-encodes spaces (Windows usernames often have them)", () => {
  assert.equal(
    fileUrl.fromPath("C:\\Users\\My Friend\\Temp\\az frame.png"),
    "file:///C:/Users/My%20Friend/Temp/az%20frame.png"
  );
});

test("percent-encodes # and ? so they are not parsed as fragment/query", () => {
  assert.equal(
    fileUrl.fromPath("/tmp/az #1?.png"),
    "file:///tmp/az%20%231%3F.png"
  );
});

test("returns empty string for empty or non-string input", () => {
  assert.equal(fileUrl.fromPath(""), "");
  assert.equal(fileUrl.fromPath(null), "");
  assert.equal(fileUrl.fromPath(undefined), "");
});
