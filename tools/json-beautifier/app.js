(function () {
  "use strict";

  var PREFS_KEY = "devtools:json-beautifier";

  var SAMPLE = {
    name: "devtools",
    version: "1.0.0",
    private: true,
    stars: 42,
    rating: 4.8,
    license: null,
    keywords: ["json", "formatter", "browser"],
    author: { name: "Jane Doe", url: "https://example.com" },
    settings: {
      theme: "dark",
      indent: 2,
      features: { autoFormat: true, collapsible: true, history: false },
    },
    releases: [
      { tag: "v1.0.0", date: "2026-12-09", notes: ["Initial release"] },
      { tag: "v0.9.0", date: "2026-11-20", notes: [] },
    ],
  };

  var input = document.getElementById("input");
  var output = document.getElementById("output");
  var inputStatus = document.getElementById("input-status");
  var outputStatus = document.getElementById("output-status");
  var indentSelect = document.getElementById("indent");
  var beautifyBtn = document.getElementById("beautify");
  var autoBtn = document.getElementById("auto-format");
  var sampleBtn = document.getElementById("sample");
  var clearBtn = document.getElementById("clear");
  var expandBtn = document.getElementById("expand-all");
  var collapseBtn = document.getElementById("collapse-all");
  var copyBtn = document.getElementById("copy");

  // Last successfully parsed value; used by Copy.
  var parsed;
  var hasResult = false;

  /* ---------- Preferences ---------- */

  var prefs = loadPrefs();

  function loadPrefs() {
    try {
      return JSON.parse(localStorage.getItem(PREFS_KEY)) || {};
    } catch (e) {
      return {};
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (e) { /* storage unavailable */ }
  }

  function indentValue() {
    return indentSelect.value === "tab" ? "\t" : Number(indentSelect.value);
  }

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

  /* ---------- Tree rendering ---------- */

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function appendKey(parent, key) {
    if (key === undefined) return;
    parent.append(el("span", "jt-key", JSON.stringify(key)), el("span", "jt-p", ": "));
  }

  function renderPrimitive(value) {
    if (value === null) return el("span", "jt-null", "null");
    switch (typeof value) {
      case "string": return el("span", "jt-string", JSON.stringify(value));
      case "number": return el("span", "jt-number", String(value));
      case "boolean": return el("span", "jt-boolean", String(value));
      default: return el("span", "jt-p", String(value));
    }
  }

  function plural(count, word) {
    return count + " " + word + (count === 1 ? "" : "s");
  }

  // key is undefined for the root and for array items.
  function renderNode(value, key, isLast, stats) {
    stats.nodes++;
    var comma = isLast ? "" : ",";

    if (value === null || typeof value !== "object") {
      var row = el("div", "jt-row");
      appendKey(row, key);
      row.append(renderPrimitive(value));
      if (comma) row.append(el("span", "jt-p", comma));
      return row;
    }

    var isArray = Array.isArray(value);
    var keys = isArray ? null : Object.keys(value);
    var count = isArray ? value.length : keys.length;
    var open = isArray ? "[" : "{";
    var close = isArray ? "]" : "}";

    if (count === 0) {
      var emptyRow = el("div", "jt-row");
      appendKey(emptyRow, key);
      emptyRow.append(el("span", "jt-p", open + close + comma));
      return emptyRow;
    }

    var details = el("details", "jt-node");
    details.open = true;

    var summary = el("summary");
    appendKey(summary, key);
    summary.append(el("span", "jt-p", open));

    var collapsed = el("span", "jt-collapsed");
    collapsed.append(
      el("span", "jt-count", plural(count, isArray ? "item" : "key")),
      el("span", "jt-p", close + comma)
    );
    summary.append(collapsed);

    var children = el("div", "jt-children");
    for (var i = 0; i < count; i++) {
      var childKey = isArray ? undefined : keys[i];
      var childValue = isArray ? value[i] : value[keys[i]];
      children.append(renderNode(childValue, childKey, i === count - 1, stats));
    }

    var closeRow = el("div", "jt-close");
    closeRow.append(el("span", "jt-p", close + comma));

    details.append(summary, children, closeRow);
    return details;
  }

  /* ---------- Status ---------- */

  function setStatus(target, text, kind) {
    target.textContent = text;
    target.classList.toggle("is-error", kind === "error");
    target.classList.toggle("is-ok", kind === "ok");
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function byteLength(text) {
    return new Blob([text]).size;
  }

  function setOutputEnabled(enabled) {
    hasResult = enabled;
    expandBtn.disabled = !enabled;
    collapseBtn.disabled = !enabled;
    copyBtn.disabled = !enabled;
  }

  function showEmpty(message) {
    output.replaceChildren(el("div", "empty", message || "Beautified JSON appears here."));
    setOutputEnabled(false);
    parsed = undefined;
  }

  /* ---------- Actions ---------- */

  function beautify() {
    var text = input.value;
    if (!text.trim()) {
      showEmpty();
      setStatus(inputStatus, "");
      setStatus(outputStatus, "");
      return false;
    }

    var result = parse(text);
    if (!result.ok) {
      setStatus(inputStatus, "Invalid JSON: " + result.error, "error");
      return false;
    }

    parsed = result.value;
    var stats = { nodes: 0 };
    var tree = renderNode(parsed, undefined, true, stats);
    output.replaceChildren(tree);
    setOutputEnabled(true);

    setStatus(inputStatus, "Valid JSON · " + formatBytes(byteLength(text)), "ok");
    setStatus(outputStatus, plural(stats.nodes, "node") + " · " +
      formatBytes(byteLength(JSON.stringify(parsed, null, indentValue()))));
    return true;
  }

  // Rewrites the original panel with formatted JSON, then beautifies.
  function formatInput() {
    if (!input.value.trim()) return;
    var result = parse(input.value);
    if (!result.ok) {
      setStatus(inputStatus, "Invalid JSON: " + result.error, "error");
      return;
    }
    var formatted = JSON.stringify(result.value, null, indentValue());
    if (input.value !== formatted) input.value = formatted;
    beautify();
  }

  function setAutoFormat(on) {
    prefs.autoFormat = on;
    savePrefs();
    autoBtn.setAttribute("aria-pressed", String(on));
    if (on) formatInput();
  }

  function setAll(open) {
    var nodes = output.querySelectorAll("details.jt-node");
    for (var i = 0; i < nodes.length; i++) {
      // Keep the root open on collapse so the top-level keys stay visible.
      nodes[i].open = open || nodes[i].parentElement === output;
    }
  }

  function copyOutput() {
    if (!hasResult) return;
    var text = JSON.stringify(parsed, null, indentValue());
    var done = function () { flash(copyBtn, "Copied"); };
    var fail = function () { flash(copyBtn, "Failed"); };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fail);
      return;
    }
    // Fallback for non-secure contexts (e.g. file://).
    var area = el("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.append(area);
    area.select();
    try {
      document.execCommand("copy") ? done() : fail();
    } catch (e) {
      fail();
    }
    area.remove();
  }

  function flash(button, label) {
    var original = button.dataset.label || button.textContent;
    button.dataset.label = original;
    button.textContent = label;
    clearTimeout(button._flashTimer);
    button._flashTimer = setTimeout(function () {
      button.textContent = original;
    }, 1200);
  }

  /* ---------- Wiring ---------- */

  if (prefs.indent) indentSelect.value = prefs.indent;
  autoBtn.setAttribute("aria-pressed", String(!!prefs.autoFormat));

  beautifyBtn.addEventListener("click", beautify);
  autoBtn.addEventListener("click", function () {
    setAutoFormat(autoBtn.getAttribute("aria-pressed") !== "true");
  });
  expandBtn.addEventListener("click", function () { setAll(true); });
  collapseBtn.addEventListener("click", function () { setAll(false); });
  copyBtn.addEventListener("click", copyOutput);

  sampleBtn.addEventListener("click", function () {
    input.value = JSON.stringify(SAMPLE);
    if (prefs.autoFormat) formatInput();
    else beautify();
    input.focus();
  });

  clearBtn.addEventListener("click", function () {
    input.value = "";
    showEmpty();
    setStatus(inputStatus, "");
    setStatus(outputStatus, "");
    input.focus();
  });

  indentSelect.addEventListener("change", function () {
    prefs.indent = indentSelect.value;
    savePrefs();
    if (prefs.autoFormat) formatInput();
    else if (hasResult) beautify();
  });

  // Auto format runs on paste and when leaving the editor, not on every keystroke,
  // so the caret never jumps while typing.
  input.addEventListener("paste", function () {
    if (prefs.autoFormat) setTimeout(formatInput, 0);
  });
  input.addEventListener("blur", function () {
    if (prefs.autoFormat) formatInput();
  });

  input.addEventListener("input", function () {
    if (inputStatus.classList.contains("is-error")) setStatus(inputStatus, "");
  });

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      beautify();
    }
  });
})();
