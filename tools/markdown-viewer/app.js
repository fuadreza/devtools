(function () {
  "use strict";

  var SAMPLE = [
    "# Project status",
    "",
    "A **Markdown** preview with _GitHub-flavored_ extras: tables, task lists, `inline code` and [links](https://example.com).",
    "",
    "## Releases",
    "",
    "| Version | Date       | Status      | Notes                 |",
    "| :------ | :--------: | ----------: | --------------------- |",
    "| 1.0.0   | 2026-01-10 | Released    | First public version  |",
    "| 1.1.0   | 2026-03-02 | Released    | Adds JSON diff        |",
    "| 1.2.0   | 2026-06-15 | In progress | Markdown viewer       |",
    "",
    "## Checklist",
    "",
    "- [x] Raw editor on the left",
    "- [x] Live preview on the right",
    "- [ ] Export to PDF",
    "",
    "> Everything renders locally. Nothing is uploaded.",
    "",
    "## Request flow",
    "",
    "```mermaid",
    "sequenceDiagram",
    "    participant U as User",
    "    participant E as Editor",
    "    participant P as Preview",
    "    U->>E: Types Markdown",
    "    E->>P: Parse and sanitize",
    "    P-->>U: Rendered HTML and diagrams",
    "```",
    "",
    "## Build pipeline",
    "",
    "```mermaid",
    "flowchart LR",
    "    A[Source] --> B{Valid?}",
    "    B -- yes --> C[Render]",
    "    B -- no --> D[Show error]",
    "    C --> E((Done))",
    "```",
    "",
    "## Code",
    "",
    "```js",
    "function greet(name) {",
    "  return `Hello, ${name}!`;",
    "}",
    "```",
    "",
  ].join("\n");

  var RENDER_DELAY = 150;

  var source = document.getElementById("source");
  var preview = document.getElementById("preview");
  var sourceStatus = document.getElementById("source-status");
  var previewStatus = document.getElementById("preview-status");
  var sampleBtn = document.getElementById("sample");
  var copyBtn = document.getElementById("copy");
  var clearBtn = document.getElementById("clear");
  var copyHtmlBtn = document.getElementById("copy-html");

  var renderTimer = null;
  var renderToken = 0;
  var diagramCounter = 0;

  /* ---------- Markdown ---------- */

  marked.use({
    gfm: true,
    breaks: false,
    renderer: {
      // Mermaid fences become a placeholder; the diagram is drawn after sanitizing.
      code: function (token) {
        var lang = (token.lang || "").trim().split(/\s+/)[0].toLowerCase();
        if (lang !== "mermaid") return false;
        return '<div class="mermaid-block"><pre class="mermaid-src">' + escapeHtml(token.text) + "</pre></div>\n";
      },
    },
  });

  // Links in the preview open in a new tab so the editor content is not lost.
  DOMPurify.addHook("afterSanitizeAttributes", function (node) {
    if (node.tagName === "A" && node.getAttribute("href")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
  });

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: "dark",
    fontFamily: getComputedStyle(document.body).fontFamily,
  });

  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- Rendering ---------- */

  function scheduleRender() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, RENDER_DELAY);
  }

  function render() {
    clearTimeout(renderTimer);
    var token = ++renderToken;
    var text = source.value;

    updateSourceStatus(text);

    var html = DOMPurify.sanitize(marked.parse(text), { ADD_ATTR: ["target"] });
    preview.innerHTML = html;

    var blocks = preview.querySelectorAll(".mermaid-block");
    if (!blocks.length) {
      setPreviewStatus(text.trim() ? "Rendered" : "", false);
      return;
    }

    setPreviewStatus("Rendering " + plural(blocks.length, "diagram") + "…", false);
    renderDiagrams(blocks, token);
  }

  function renderDiagrams(blocks, token) {
    var failed = 0;
    var jobs = Array.prototype.map.call(blocks, function (block) {
      var code = block.querySelector(".mermaid-src").textContent;
      var id = "mermaid-" + ++diagramCounter;
      return mermaid.render(id, code).then(
        function (result) {
          if (token !== renderToken) return;
          block.innerHTML = result.svg;
          if (result.bindFunctions) result.bindFunctions(block);
        },
        function (err) {
          cleanupMermaidLeftovers(id);
          if (token !== renderToken) return;
          failed++;
          showDiagramError(block, code, err);
        }
      );
    });

    // Mermaid renders sequentially internally; wait for all before reporting.
    Promise.all(jobs).then(function () {
      if (token !== renderToken) return;
      var total = blocks.length;
      if (failed) {
        setPreviewStatus(plural(failed, "diagram") + " of " + total + " failed to render", true);
      } else {
        setPreviewStatus("Rendered " + plural(total, "diagram"), false);
      }
    });
  }

  function showDiagramError(block, code, err) {
    block.classList.add("is-error");
    block.textContent = "";
    var message = document.createElement("p");
    message.className = "mermaid-error";
    message.textContent = "Mermaid error: " + ((err && (err.message || err.str)) || String(err));
    var pre = document.createElement("pre");
    pre.className = "mermaid-src";
    pre.textContent = code;
    block.append(message, pre);
  }

  // On a syntax error Mermaid can leave its temporary container in <body>.
  function cleanupMermaidLeftovers(id) {
    ["d" + id, id].forEach(function (leftoverId) {
      var node = document.getElementById(leftoverId);
      if (node && !preview.contains(node)) node.remove();
    });
  }

  function updateSourceStatus(text) {
    if (!text) {
      sourceStatus.textContent = "";
      return;
    }
    var lines = text.split("\n").length;
    var words = (text.match(/\S+/g) || []).length;
    sourceStatus.textContent =
      plural(lines, "line") + " · " + plural(words, "word") + " · " + plural(text.length, "char");
  }

  function setPreviewStatus(message, isError) {
    previewStatus.textContent = message;
    previewStatus.classList.toggle("is-error", !!isError);
  }

  function plural(n, word) {
    return n.toLocaleString() + " " + word + (n === 1 ? "" : "s");
  }

  /* ---------- Clipboard ---------- */

  function copyText(text, button) {
    if (!text) return;
    var done = function () { flash(button, "Copied"); };
    var fail = function () { flash(button, "Failed"); };

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fail);
      return;
    }
    // Fallback for non-secure contexts (e.g. file://).
    var area = document.createElement("textarea");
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

  /* ---------- Events ---------- */

  source.addEventListener("input", scheduleRender);

  // Tab inserts two spaces instead of leaving the editor.
  source.addEventListener("keydown", function (event) {
    if (event.key !== "Tab" || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    var start = source.selectionStart;
    var end = source.selectionEnd;
    source.setRangeText("  ", start, end, "end");
    scheduleRender();
  });

  sampleBtn.addEventListener("click", function () {
    source.value = SAMPLE;
    render();
    source.focus();
  });

  clearBtn.addEventListener("click", function () {
    source.value = "";
    render();
    source.focus();
  });

  copyBtn.addEventListener("click", function () {
    copyText(source.value, copyBtn);
  });

  copyHtmlBtn.addEventListener("click", function () {
    copyText(preview.innerHTML, copyHtmlBtn);
  });

  source.value = SAMPLE;
  render();
})();
