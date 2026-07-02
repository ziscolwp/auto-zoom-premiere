(function (root) {
  "use strict";

  const STORAGE_KEY = "az.anchor";

  const els = {
    preview: document.getElementById("preview"),
    frame: document.getElementById("frame"),
    marker: document.getElementById("marker"),
    empty: document.getElementById("preview-empty"),
    state: document.getElementById("anchor-state"),
    center: document.getElementById("btn-center"),
    upper: document.getElementById("btn-upper"),
    toggle: document.getElementById("anchor-toggle"),
    chev: document.getElementById("anchor-chev"),
    body: document.getElementById("anchor-body"),
  };

  function setExpanded(expanded) {
    els.body.classList.toggle("hidden", !expanded);
    els.toggle.setAttribute("aria-expanded", String(expanded));
    els.chev.innerHTML = expanded ? "&#9662;" : "&#9656;";
  }

  els.toggle.addEventListener("click", () => {
    setExpanded(els.body.classList.contains("hidden"));
  });

  function load() {
    try {
      const raw = root.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (root.anchorMath.isValidAnchor(saved.anchor)) return saved;
      }
    } catch (e) { /* corrupted storage falls through to default */ }
    return { anchor: root.anchorMath.snapCenter(), locked: false };
  }

  let current = load();

  function render() {
    els.marker.style.left = current.anchor.x * 100 + "%";
    els.marker.style.top = current.anchor.y * 100 + "%";
    els.state.textContent = current.locked
      ? `locked at ${(current.anchor.x * 100).toFixed(0)}%, ${(current.anchor.y * 100).toFixed(0)}%`
      : "center (default)";
    els.state.classList.toggle("locked", current.locked);
  }

  function set(anchor, locked) {
    current = { anchor, locked };
    root.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    render();
  }

  els.preview.addEventListener("click", (event) => {
    const box = els.preview.getBoundingClientRect();
    const a = root.anchorMath.normFromClick(
      event.clientX - box.left,
      event.clientY - box.top,
      box.width,
      box.height
    );
    if (a) set(a, true);
  });

  els.center.addEventListener("click", () => set(root.anchorMath.snapCenter(), true));
  els.upper.addEventListener("click", () => set(root.anchorMath.snapUpperThird(), true));

  root.anchorPicker = {
    get() {
      return current.anchor;
    },
    showFrame(filePath) {
      els.frame.src = root.fileUrl.fromPath(filePath);
      els.empty.classList.add("hidden");
    },
  };

  render();
})(window);
