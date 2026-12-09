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
];
