/*
 * Tool registry. The homepage renders its tool list from this array.
 * To add a tool: create tools/<id>/index.html and add an entry here.
 * `path` is relative to the site root.
 */
window.DEVTOOLS_TOOLS = [
  {
    id: "json-beautifier",
    name: "JSON Beautifier",
    description: "Format, validate and explore JSON with a collapsible tree view.",
    icon: "{ }",
    path: "tools/json-beautifier/",
    tags: ["json", "format", "validate"],
  },
  {
    id: "json-diff",
    name: "JSON Diff",
    description: "Compare two JSON documents side by side with the differing fields highlighted.",
    icon: "±",
    path: "tools/json-diff/",
    tags: ["json", "diff", "compare"],
  },
  {
    id: "markdown-viewer",
    name: "Markdown Viewer",
    description: "Write Markdown and preview it side by side, with tables and Mermaid diagrams.",
    icon: "M↓",
    path: "tools/markdown-viewer/",
    tags: ["markdown", "preview", "mermaid"],
  },
];
