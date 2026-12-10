(function () {
  "use strict";

  var SAMPLE_LEFT = {
    name: "devtools",
    version: "1.0.0",
    private: true,
    stars: 42,
    license: null,
    keywords: ["json", "formatter", "browser"],
    author: { name: "Jane Doe", url: "https://example.com" },
    settings: { theme: "dark", indent: 2, features: { autoFormat: true, history: false } },
  };

  var SAMPLE_RIGHT = {
    name: "devtools",
    version: "1.1.0",
    private: true,
    stars: 57,
    license: "MIT",
    keywords: ["json", "formatter", "diff"],
    author: { name: "Jane Doe" },
    settings: { theme: "dark", indent: 4, features: { autoFormat: true, history: true, diff: true } },
  };

  var left = document.getElementById("left");
  var right = document.getElementById("right");
  var leftDiff = document.getElementById("left-diff");
  var rightDiff = document.getElementById("right-diff");
  var leftStatus = document.getElementById("left-status");
  var rightStatus = document.getElementById("right-status");
  var summary = document.getElementById("summary");
  var toggleBtn = document.getElementById("toggle");
  var sampleBtn = document.getElementById("sample");
  var swapBtn = document.getElementById("swap");
  var clearLeftBtn = document.getElementById("clear-left");
  var clearRightBtn = document.getElementById("clear-right");
  var editOnly = document.querySelectorAll("[data-edit-only]");

  var comparing = false;

  /* ---------- Parsing ---------- */

  function parse(text) {
    try {
      return { ok: true, value: JSON.parse(text) };
    } catch (err) {
      return { ok: false, error: describeError(err, text) };
    }
  }

  // Older engines report only "at position N"; add line/column for those.
  function describeError(err, text) {
    var message = err.message;
    var match = /position (\d+)/.exec(message);
    if (match && !/line \d+/.test(message)) {
      var pos = Number(match[1]);
      var before = text.slice(0, pos);
      var line = before.split("\n").length;
      var column = pos - before.lastIndexOf("\n");
      message += " (line " + line + ", column " + column + ")";
    }
    return message;
  }

  /* ---------- Diff ---------- */

  var hasOwn = Object.prototype.hasOwnProperty;

  function isObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function childPath(path, key) {
    if (typeof key === "number") return path + "[" + key + "]";
    if (/^[A-Za-z_$][\w$]*$/.test(key)) return path + "." + key;
    return path + "[" + JSON.stringify(key) + "]";
  }

  // Walks both values and records every leaf path whose value differs.
  // Objects and arrays are descended into; a type mismatch is reported at that path.
  function diff(a, b, path, out) {
    if (isObject(a) && isObject(b)) {
      var keys = Object.keys(a);
      Object.keys(b).forEach(function (k) {
        if (!hasOwn.call(a, k)) keys.push(k);
      });
      keys.forEach(function (k) {
        var inA = hasOwn.call(a, k);
        var inB = hasOwn.call(b, k);
        var p = childPath(path, k);
        if (inA && inB) diff(a[k], b[k], p, out);
        else out.push({ path: p, kind: inA ? "removed" : "added", left: a[k], right: b[k] });
      });
      return out;
    }

    if (Array.isArray(a) && Array.isArray(b)) {
      var len = Math.max(a.length, b.length);
      for (var i = 0; i < len; i++) {
        var p2 = childPath(path, i);
        if (i < a.length && i < b.length) diff(a[i], b[i], p2, out);
        else out.push({ path: p2, kind: i < a.length ? "removed" : "added", left: a[i], right: b[i] });
      }
      return out;
    }

    if (a !== b) out.push({ path: path, kind: "changed", left: a, right: b });
    return out;
  }

  /* ---------- Rendering ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function renderValue(value) {
    if (value === null) return el("span", "jt-null", "null");
    switch (typeof value) {
      case "string": return el("span", "jt-string", JSON.stringify(value));
      case "number": return el("span", "jt-number", String(value));
      case "boolean": return el("span", "jt-boolean", String(value));
      default: return el("span", "jt-p", JSON.stringify(value, null, 2));
    }
  }

  function renderRow(change, side) {
    var present = side === "left" ? change.kind !== "added" : change.kind !== "removed";
    var kindClass = change.kind === "changed" ? "is-changed" : present ? "is-present" : "is-missing";

    var row = el("div", "diff-row " + kindClass);
    row.append(el("div", "diff-path", change.path));

    var value = el("pre", "diff-value");
    if (present) value.append(renderValue(change[side]));
    else value.append(el("span", "diff-missing", "missing"));
    row.append(value);
    return row;
  }

  // Rows on both sides hold different values, so equalize heights to keep them aligned.
  function alignRows() {
    var a = leftDiff.querySelectorAll(".diff-row");
    var b = rightDiff.querySelectorAll(".diff-row");
    for (var i = 0; i < a.length; i++) {
      a[i].style.minHeight = b[i].style.minHeight = "";
    }
    for (var j = 0; j < a.length; j++) {
      var h = Math.max(a[j].offsetHeight, b[j].offsetHeight) + "px";
      a[j].style.minHeight = b[j].style.minHeight = h;
    }
  }

  /* ---------- Status ---------- */

  function setStatus(target, text, kind) {
    target.textContent = text;
    target.classList.toggle("is-error", kind === "error");
    target.classList.toggle("is-ok", kind === "ok");
  }

  function plural(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function byteLength(text) {
    return new Blob([text]).size;
  }

  function validate(textarea, status) {
    var text = textarea.value;
    if (!text.trim()) {
      setStatus(status, "Paste JSON to compare", "error");
      return null;
    }
    var result = parse(text);
    if (!result.ok) {
      setStatus(status, "Invalid JSON: " + result.error, "error");
      return null;
    }
    setStatus(status, "Valid JSON · " + formatBytes(byteLength(text)), "ok");
    return result;
  }

  /* ---------- Modes ---------- */

  function compare() {
    var a = validate(left, leftStatus);
    var b = validate(right, rightStatus);
    if (!a || !b) return;

    var changes = diff(a.value, b.value, "$", []);
    var counts = { changed: 0, added: 0, removed: 0 };
    changes.forEach(function (c) { counts[c.kind]++; });

    if (changes.length === 0) {
      var same = "No differences. Both JSON values are equal.";
      leftDiff.replaceChildren(el("div", "empty", same));
      rightDiff.replaceChildren(el("div", "empty", same));
      setStatus(summary, "Identical", "ok");
    } else {
      leftDiff.replaceChildren.apply(leftDiff, changes.map(function (c) { return renderRow(c, "left"); }));
      rightDiff.replaceChildren.apply(rightDiff, changes.map(function (c) { return renderRow(c, "right"); }));
      setStatus(summary, plural(changes.length, "difference") + " · " +
        counts.changed + " changed, " + counts.removed + " only left, " + counts.added + " only right");
    }

    setMode(true);
    alignRows();
    leftDiff.scrollTop = rightDiff.scrollTop = 0;
  }

  function edit() {
    setMode(false);
    setStatus(summary, "");
    left.focus();
  }

  function setMode(on) {
    comparing = on;
    toggleBtn.textContent = on ? "Edit" : "Compare";
    left.hidden = right.hidden = on;
    leftDiff.hidden = rightDiff.hidden = !on;
    editOnly.forEach(function (node) { node.hidden = on; });
  }

  function toggle() {
    if (comparing) edit();
    else compare();
  }

  /* ---------- Wiring ---------- */

  toggleBtn.addEventListener("click", toggle);

  sampleBtn.addEventListener("click", function () {
    left.value = JSON.stringify(SAMPLE_LEFT, null, 2);
    right.value = JSON.stringify(SAMPLE_RIGHT, null, 2);
    setStatus(leftStatus, "");
    setStatus(rightStatus, "");
    left.focus();
  });

  swapBtn.addEventListener("click", function () {
    var tmp = left.value;
    left.value = right.value;
    right.value = tmp;
    setStatus(leftStatus, "");
    setStatus(rightStatus, "");
  });

  clearLeftBtn.addEventListener("click", function () {
    left.value = "";
    setStatus(leftStatus, "");
    left.focus();
  });

  clearRightBtn.addEventListener("click", function () {
    right.value = "";
    setStatus(rightStatus, "");
    right.focus();
  });

  [[left, leftStatus], [right, rightStatus]].forEach(function (pair) {
    pair[0].addEventListener("input", function () {
      if (pair[1].classList.contains("is-error")) setStatus(pair[1], "");
    });
  });

  // Keep both diff panels scrolled together so matching rows stay side by side.
  var syncing = false;
  function syncScroll(from, to) {
    from.addEventListener("scroll", function () {
      if (syncing) { syncing = false; return; }
      if (to.scrollTop === from.scrollTop) return;
      syncing = true;
      to.scrollTop = from.scrollTop;
    });
  }
  syncScroll(leftDiff, rightDiff);
  syncScroll(rightDiff, leftDiff);

  window.addEventListener("resize", function () {
    if (comparing) alignRows();
  });

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      toggle();
    }
  });
})();
