# unblinking.in

Static site built with Eleventy, hosted on GitHub Pages. No database, no server, no cookies, no analytics.

- `content/` entries, one Markdown file each
- `data/` site settings and home page choices
- `includes/`, `pages/` templates
- `assets/` styles, script, fonts, covers
- `docs/` release record
- `samples/` used only for the private preview (`PREVIEW=1 npm run build`)
- `.pages.yml` editing screens for Pages CMS
- `.github/workflows/publish.yml` builds and publishes

Build locally: Node 22 or newer, `npm ci`, `npm run build`. Output is in `_site/`.

Restore an earlier version: revert the commit on GitHub. The site rebuilds from it.

Fonts: Tiro Devanagari Sanskrit and Hindi, Mukta, Noto Nastaliq Urdu, all under the SIL Open Font License 1.1.
