(function (root) {
  "use strict";

  const fileUrl = {
    // OS-native absolute path -> file:/// URL the embedded Chromium accepts.
    // Handles Windows backslash paths and drive letters (file:///C:/...) as
    // well as POSIX paths; encodes characters encodeURI leaves meaningful.
    fromPath(path) {
      if (typeof path !== "string" || path.length === 0) return "";
      const forward = path.replace(/\\/g, "/").replace(/^\/+/, "");
      return "file:///" + encodeURI(forward)
        .replace(/#/g, "%23")
        .replace(/\?/g, "%3F");
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = fileUrl;
  } else {
    root.fileUrl = fileUrl;
  }
})(typeof window !== "undefined" ? window : globalThis);
