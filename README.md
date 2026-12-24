# devtools

Small developer tools that run entirely in the browser. Plain HTML, CSS and JavaScript: no build step, no network calls. Third-party libraries are vendored next to the tool that uses them.

## Tools

| Tool | Path |
| --- | --- |
| JSON Beautifier | `tools/json-beautifier/` |
| JSON Diff | `tools/json-diff/` |
| Markdown Viewer | `tools/markdown-viewer/` |

## Run locally

Any static file server works, for example:

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Opening `index.html` directly from disk also works. Copy falls back to `execCommand` there because the Clipboard API needs a secure context.

## Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. In the repository, go to **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, pick `main` and `/ (root)`.

All links are relative, so the site works both at `https://<user>.github.io/<repo>/` and on a custom domain. `.nojekyll` tells Pages to serve the files as they are.

## Structure

```
index.html                    Homepage, renders the tool list
assets/css/themes.css         Theme tokens, one [data-theme] block per theme
assets/css/base.css           Shared layout and components
assets/js/theme.js            Theme registry and switcher
assets/js/tools.js            Tool registry used by the homepage
tools/json-beautifier/        JSON Beautifier page, styles and script
tools/json-diff/              JSON Diff page, styles and script
tools/markdown-viewer/        Markdown Viewer page, styles and script
tools/markdown-viewer/vendor/ Vendored marked, DOMPurify and Mermaid builds
```

## Add a tool

1. Create `tools/<id>/index.html`. Copy the header and footer from `tools/json-beautifier/index.html` so the shared CSS and theme script load with `../../` paths.
2. Add an entry to `assets/js/tools.js`.

## Add a theme

1. Copy the `[data-theme="dark"]` block in `assets/css/themes.css`, rename it (for example `light` or `neon`) and change the values. Every variable must be defined.
2. Register the id in the `THEMES` array in `assets/js/theme.js`.

The theme selector in the header turns on automatically once more than one theme is registered. The choice is saved in `localStorage`.
