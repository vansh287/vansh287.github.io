# Vansh Pandit — personal site

Two static pages from one content file. No framework. The only outside request is the visit counter.

| | |
|---|---|
| `index.html` | The built site. **Generated — edit the content, not this file.** |
| `site/content.json` | Every word on the site. |
| `site/template.html.j2`, `site/paper.html.j2` | The structure of the main page and of the paper page. |
| `site/partials/` | Styles, scripts and drawn figures. `tokens.css` holds the colours, type and themes both pages share. `scenes.js` (project drawings), `figures.js` and `shift.js` (the experiment) are copied to `js/` and load late. |
| `build.py` | Renders `content.json` + templates → `index.html` and `paper.html`, and stamps the sitemap. |
| `editor.py`, `site/editor.html` | The local editing app. |
| `fonts/` | Gambetta (headings) and Switzer (text), Indian Type Foundry via Fontshare, free for commercial use. Self-hosted woff2. |
| `img/vansh.jpg` | Portrait used in the introduction and the link-preview card. |
| `figures/` | The original figures from the HECKTOR paper (MIT), linked from the redrawn versions on the page. |
| `js/` | [COBE](https://github.com/shuding/cobe) and its WebGL layer `phenomenon`, self-hosted (12 KB together) for the globe. |
| `og-image.html` → `og-image.png` | Source and output for the link-preview card. |
| `robots.txt`, `sitemap.xml` | Crawl hints. |
| `paper.html` | The paper edition, linked from the footer. **Generated** like the main page. |

## Design notes

**One idea: two ways of looking.** The tagline is *I teach machines to see*, so the portrait is a slider:
under the photo lies the machine's view of it. The edges are found in the browser from the real pixels
(blur, Sobel gradients, non-maximum suppression, coloured by direction). The line rests at the right
end, where a thin strip and a handle show that there is something to slide. A mouse or a finger drags
it, it stays where it is left, and a button turns the whole picture. The project drawings follow the
same rule: where one shows a computation, the computation is real.

**The probe can be taken.** The first project drawing plays by itself until a visitor drags the probe, taps
the ring, uses the arrow keys or presses the button under it. Then only what they have scanned is painted,
the rest stays empty, and once all 24 views are in, the volume builds. The block with two arrows means
"this can be dragged" both here and on the portrait. The code is `hands()` in `scenes.js`, the words are
under `hands` in `content.json`.

**The page is the sky of the portrait.** The background starts in the grey-blue of that sky and fades
into a paler page; the dark theme is the same sky at night. Figures lie on it as white sheets.

**The reading room.** Scans are read in the dark, so *Research* (`.room`) goes dark from edge to edge
in either theme, and the top bar goes dark with it. A section only needs the class: its colours are
tokens, and the drawings take their colours from where they sit.

**Figures are drawn in the page**, not pasted in, so they follow the theme and stay readable on a
phone. The pipeline's wires are routed from where its boxes really are; the results can be ranked
by the average or the weakest hospital. Chart colours are checked for colour-blind separation.

**The experiment** under *Research interests* is real. `shift.js` trains two small models in a web
worker when the visitor gets there: a logistic regression on 24 x 24 pixels, and one that measures the
spot. Then it tests both on 500 new spots at 21 scanner settings. Seeds are fixed, so everyone sees
the same numbers. Add `?lab=1` to the address to read them from the console (`__lab.get()`).

**Every project has its own address** (`#tomography`, `#quantus`, `#petct`, `#driving`,
`#from-scratch`, `#drone`), so an email can link straight to the relevant one.

**Print.** The main page prints as three plain pages with the addresses written out. The paper page
prints as a two-column paper on two.


A **single** accent, the ink blue `#1d4f91`, used only for links, small markers and the primary button.
Orange marks the unknown and the weakest. Gambetta sets the headings, Switzer everything else.
All colours live in `site/partials/tokens.css`:

```
        sky      page     sheets   text     muted    accent
day     #d2dee6  #eef3f6  #ffffff  #121920  #43505b  #1d4f91
night   #1d2833  #11161c  #1a2129  #e8edf1  #a9b4be  #8bb4e8
room    -        #0b0f14  #151b22  #eef2f5  #abb6c0  #8fb8ea
```

Navigation is a three-line button fixed to the top right; it opens a panel of numbered
section links plus the external profiles, closes on Escape, on scrim click, or on choosing a
link. The map in *Where I've worked* carries over from the earlier version of this site,
restyled to the current palette, with hover and tap read-out.

**Both themes.** Light is the default; dark follows the system unless the visitor picks one
with the sun/moon button, and the choice is remembered in `localStorage`. An inline script in
`<head>` applies the stored theme before first paint so there is no flash. Every colour is a
token, so the two themes share one set of rules — the contact band is deliberately *lighter*
than the page in dark mode so it still reads as a separate block.

**Motion** is deliberate: hover feedback on work rows, tags, buttons and menu items; a
one-off entrance on the introduction; an eased cross-fade when the theme flips; the three
dots travelling the map arcs. Blocks further down lift into place on scroll via the native
`animation-timeline: view()` — it animates position only, never opacity, so a browser without
support (or a stalled timeline) still shows every word. A faint SVG grain sits over the whole
page to give the flat colour some tooth.

## Performance

The whole page is **~254 KB** over 9 requests, images included.

Figures and the portrait ship as WebP with `srcset`/`sizes` and a PNG/JPEG fallback in a
`<picture>`, so the browser fetches only the variant it needs — the pipeline diagram drops
from 500 KB to 46 KB at a 900 px slot. The two above-the-fold font files are preloaded, and
unused weights were removed from the family. Figure 1 links out to a full-resolution WebP for
anyone who wants to read the small type.

Regenerate the image variants after replacing a source file:

```bash
python - <<'EOF'
from PIL import Image
src = Image.open('figures/pipeline.png').convert('RGB')
for w in (2000, 1400, 900):
    src.resize((w, round(src.height*w/src.width)), Image.LANCZOS).save(
        f'figures/pipeline-{w}.webp', 'WEBP', quality=88, method=6)
src.save('figures/pipeline-full.webp', 'WEBP', quality=90, method=6)
EOF
```

## Accessibility and markup

Skip link, focus-visible outlines, a focus loop inside the open menu, Escape to close,
`aria-expanded` on the button, full alt text on every figure, and `prefers-reduced-motion`
honoured. JSON-LD describes both the person and the paper (`ScholarlyArticle`).

## Editing without touching code

Double-click **`Edit website.bat`** (or run `python editor.py`). A small app opens at
`http://127.0.0.1:8765` with the site previewed live beside the form.

Fourteen sections down the left: basics, photo, introduction, recent, interests, publication,
research, map, other work, education, beyond, contact, paper page, menu. Lists can be reordered with ↑ ↓
and deleted, and **+ Add** appends a new entry. Press **Save & rebuild** (or Ctrl+S) and
both pages are regenerated immediately.

For the photo, drop in a new picture and drag the two sliders until your face sits well —
every size the page needs is generated for you, and the original is kept so the crop can be
redone later.

Plain fields are escaped for you, so you can type real characters (`·`, `–`, `→`, `&`)
without worrying. Only fields labelled as accepting HTML will render markup.

Every save writes a timestamped copy into `site/backups/` (the last 20 are kept), and the
server binds to localhost only — nothing leaves your machine.

If you would rather edit the JSON directly, change `site/content.json` and run
`python build.py`.

## Run locally

```bash
python -m http.server 8742
# http://localhost:8742/
```

Serve it rather than opening the file directly — `file://` blocks the image loads.

## Regenerating the link-preview image

```bash
python -m http.server 8742
chrome --headless --screenshot=og-image.png --window-size=1200,630 \
       --hide-scrollbars http://localhost:8742/og-image.html
```

## The paper edition

`paper.html` tells the same story laid out as a preprint (*"Learning to see, carefully"*). Its facts
come from `content.json`, so it can't drift away from the main page; only the abstract and the
introduction are its own (the `paper` block, or *Paper page* in the editor).

## Deploy

Plain static files, served from `main` at
[vansh287.github.io](https://vansh287.github.io/).
