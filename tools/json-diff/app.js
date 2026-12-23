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

  // A line is { depth, tokens: [[className, text], ...] }; tokens become spans on render.
  function keyTokens(key) {
    return typeof key === "string" ? [["jt-key", JSON.stringify(key)], ["jt-p", ": "]] : [];
  }

  function scalarToken(value) {
    if (value === null) return ["jt-null", "null"];
    switch (typeof value) {
      case "string": return ["jt-string", JSON.stringify(value)];
      case "number": return ["jt-number", String(value)];
      case "boolean": return ["jt-boolean", String(value)];
      default: return ["jt-p", String(value)];
    }
  }

  function isContainer(value) {
    return Array.isArray(value) || isObject(value);
  }

  function size(value) {
    return Array.isArray(value) ? value.length : Object.keys(value).length;
  }

  function withComma(tokens, comma) {
    return comma ? tokens.concat([["jt-p", ","]]) : tokens;
  }

  // Formats one value as pretty-printed lines (2-space indent, like JSON.stringify).
  function valueLines(value, depth, key, comma, out) {
    if (isContainer(value)) {
      var arr = Array.isArray(value);
      var keys = arr ? null : Object.keys(value);
      var n = arr ? value.length : keys.length;
      var open = arr ? "[" : "{";
      var close = arr ? "]" : "}";
      if (n === 0) {
        out.push({ depth: depth, tokens: withComma(keyTokens(key).concat([["jt-p", open + close]]), comma) });
        return out;
      }
      out.push({ depth: depth, tokens: keyTokens(key).concat([["jt-p", open]]) });
      for (var i = 0; i < n; i++) {
        valueLines(arr ? value[i] : value[keys[i]], depth + 1, arr ? i : keys[i], i < n - 1, out);
      }
      out.push({ depth: depth, tokens: withComma([["jt-p", close]], comma) });
      return out;
    }
    out.push({ depth: depth, tokens: withComma(keyTokens(key).concat([scalarToken(value)]), comma) });
    return out;
  }

  function oneSided(lines, side, rows) {
    lines.forEach(function (line) {
      rows.push(side === "left" ? { left: line, right: null, changed: true } : { left: null, right: line, changed: true });
    });
  }

  // Builds aligned row pairs for both sides. A field present on only one side gets
  // blank filler lines on the other, so matching fields always sit on the same row.
  function pairLines(a, b, depth, key, commaA, commaB, rows) {
    var bothObj = isObject(a) && isObject(b);
    var bothArr = Array.isArray(a) && Array.isArray(b);

    if ((bothObj || bothArr) && (size(a) > 0 || size(b) > 0)) {
      var open = bothArr ? "[" : "{";
      var close = bothArr ? "]" : "}";
      rows.push({
        left: { depth: depth, tokens: keyTokens(key).concat([["jt-p", open]]) },
        right: { depth: depth, tokens: keyTokens(key).concat([["jt-p", open]]) },
        changed: false,
      });

      if (bothArr) {
        var len = Math.max(a.length, b.length);
        for (var i = 0; i < len; i++) {
          var ca = i < a.length - 1;
          var cb = i < b.length - 1;
          if (i < a.length && i < b.length) pairLines(a[i], b[i], depth + 1, i, ca, cb, rows);
          else if (i < a.length) oneSided(valueLines(a[i], depth + 1, i, ca, []), "left", rows);
          else oneSided(valueLines(b[i], depth + 1, i, cb, []), "right", rows);
        }
      } else {
        var keysA = Object.keys(a);
        var keysB = Object.keys(b);
        var keys = keysA.concat(keysB.filter(function (k) { return !hasOwn.call(a, k); }));
        keys.forEach(function (k) {
          var inA = hasOwn.call(a, k);
          var inB = hasOwn.call(b, k);
          var ca = inA && keysA.indexOf(k) < keysA.length - 1;
          var cb = inB && keysB.indexOf(k) < keysB.length - 1;
          if (inA && inB) pairLines(a[k], b[k], depth + 1, k, ca, cb, rows);
          else if (inA) oneSided(valueLines(a[k], depth + 1, k, ca, []), "left", rows);
          else oneSided(valueLines(b[k], depth + 1, k, cb, []), "right", rows);
        });
      }

      rows.push({
        left: { depth: depth, tokens: withComma([["jt-p", close]], commaA) },
        right: { depth: depth, tokens: withComma([["jt-p", close]], commaB) },
        changed: false,
      });
      return rows;
    }

    // Scalars, empty containers, or a type mismatch: show each side whole.
    var la = valueLines(a, depth, key, commaA, []);
    var lb = valueLines(b, depth, key, commaB, []);
    var changed = diff(a, b, "$", []).length > 0;
    for (var j = 0; j < Math.max(la.length, lb.length); j++) {
      rows.push({ left: la[j] || null, right: lb[j] || null, changed: changed });
    }
    return rows;
  }

  function renderSide(rows, side) {
    var view = el("div", "code-view");
    var number = 0;
    rows.forEach(function (row) {
      var line = row[side];
      var node = el("div", "line" + (row.changed ? " is-changed" : "") + (line ? "" : " is-filler"));
      node.append(el("span", "ln", line ? String(++number) : ""));
      var code = el("span", "code");
      if (line) {
        code.append("  ".repeat(line.depth));
        line.tokens.forEach(function (t) { code.append(el("span", t[0], t[1])); });
      }
      node.append(code);
      view.append(node);
    });
    return view;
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

    var rows = pairLines(a.value, b.value, 0, null, false, false, []);
    leftDiff.replaceChildren(renderSide(rows, "left"));
    rightDiff.replaceChildren(renderSide(rows, "right"));

    if (changes.length === 0) {
      setStatus(summary, "Identical", "ok");
    } else {
      setStatus(summary, plural(changes.length, "difference") + " · " +
        counts.changed + " changed, " + counts.removed + " only left, " + counts.added + " only right");
    }

    setMode(true);
    leftDiff.scrollTop = rightDiff.scrollTop = 0;
    leftDiff.scrollLeft = rightDiff.scrollLeft = 0;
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

  // Keep both diff panels scrolled together so matching lines stay side by side.
  var syncing = false;
  function syncScroll(from, to) {
    from.addEventListener("scroll", function () {
      if (syncing) { syncing = false; return; }
      if (to.scrollTop === from.scrollTop && to.scrollLeft === from.scrollLeft) return;
      syncing = true;
      to.scrollTop = from.scrollTop;
      to.scrollLeft = from.scrollLeft;
    });
  }
  syncScroll(leftDiff, rightDiff);
  syncScroll(rightDiff, leftDiff);

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      toggle();
    }
  });
})();
