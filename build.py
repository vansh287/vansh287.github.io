#!/usr/bin/env python3
"""Render index.html and paper.html from site/content.json.

Run directly (python build.py) or let the editor call it when you save.
Everything editable lives in site/content.json; the CSS and JS are copied
through untouched from site/partials/.
"""

import base64
import hashlib
import io
import json
import re
import sys
from datetime import date
from pathlib import Path

from jinja2 import Environment, FileSystemLoader

ROOT = Path(__file__).resolve().parent
SITE = ROOT / "site"
PARTIALS = SITE / "partials"
CONTENT = SITE / "content.json"
OUTPUT = ROOT / "index.html"
PAPER = ROOT / "paper.html"


def load_content():
    with CONTENT.open(encoding="utf-8") as fh:
        return json.load(fh)


def build_jsonld(c):
    """ProfilePage + WebSite + Person + ScholarlyArticle, linked by @id and
    kept in step with the visible content. Checked with validator.schema.org."""
    url = c["meta"]["url"]
    me, site, page = url + "#me", url + "#website", url + "#page"
    person = c["person"]
    pub = c["publication"]
    schema = pub.get("schema", {})

    graph = [
        {
            "@type": "ProfilePage",
            "@id": page,
            "url": url,
            "name": c["meta"]["title"],
            "inLanguage": "en",
            "isPartOf": {"@id": site},
            "mainEntity": {"@id": me},
            "dateModified": date.today().isoformat(),
        },
        # Google reads the site name shown above search results from this,
        # on the domain's home page (so the site must live at the root).
        {
            "@type": "WebSite",
            "@id": site,
            "name": c["meta"].get("site_name", person["name"]),
            "alternateName": c["meta"].get("site_alt_names", []),
            "url": url,
            "publisher": {"@id": me},
        },
        {
            "@type": "Person",
            "@id": me,
            "name": person["name"],
            "url": url,
            "image": url.rstrip("/") + "/img/vansh.jpg",
            "email": "mailto:" + person["email"],
            "jobTitle": person["job_title"],
            "description": person["schema_description"],
            "affiliation": {"@type": "CollegeOrUniversity", "name": person["affiliation"]},
            "knowsAbout": person["knows_about"],
            "sameAs": [u for u in (person["github"], person["linkedin"], person.get("scholar"), person.get("orcid")) if u],
        },
    ]

    if pub.get("title"):
        article = {
            "@type": "ScholarlyArticle",
            "@id": url + "#paper",
            "headline": pub["title"],
            "name": pub["title"],
            "author": [
                {"@id": me, "@type": "Person", "name": n} if n == person["name"] else {"@type": "Person", "name": n}
                for n in schema.get("authors", [person["name"]])
            ],
            "datePublished": schema.get("date_published", ""),
            "inLanguage": "en",
            "license": schema.get("license", ""),
            "keywords": schema.get("keywords", []),
            "url": next((l["href"] for l in pub.get("links", [])), ""),
        }
        if schema.get("event"):
            article["publication"] = {"@type": "PublicationEvent", "name": schema["event"]}
        if schema.get("proceedings"):
            book = {"@type": "Book", "name": schema["proceedings"]}
            if schema.get("publisher"):
                book["publisher"] = {"@type": "Organization", "name": schema["publisher"]}
            article["isPartOf"] = book
        graph.append(article)

    return json.dumps({"@context": "https://schema.org", "@graph": graph}, indent=2, ensure_ascii=False)


def paper_jsonld(c):
    """The paper page as a WebPage about the same person, tied to the home page by @id."""
    url = c["meta"]["url"]
    return json.dumps({
        "@context": "https://schema.org",
        "@type": "WebPage",
        "@id": url + "paper.html",
        "url": url + "paper.html",
        "name": c["paper"]["title"],
        "description": c["paper"]["description"],
        "inLanguage": "en",
        "dateModified": date.today().isoformat(),
        "isPartOf": {"@type": "WebSite", "@id": url + "#website", "name": c["meta"].get("site_name", c["person"]["name"]), "url": url},
        "author": {"@type": "Person", "@id": url + "#me", "name": c["person"]["name"], "url": url},
    }, indent=2, ensure_ascii=False)


def stamp_sitemap(url):
    """Give both pages in sitemap.xml today's date, so it never goes stale."""
    sm = ROOT / "sitemap.xml"
    if not sm.exists():
        return
    text = sm.read_text(encoding="utf-8")
    new = re.sub(r"(<loc>" + re.escape(url) + r"(?:paper\.html)?</loc>\s*<lastmod>)[^<]*(</lastmod>)",
                 lambda m: m.group(1) + date.today().isoformat() + m.group(2), text)
    if new != text:
        sm.write_text(new, encoding="utf-8")


def portrait_lqip():
    """A 12 x 15 px copy of the portrait as a data URI. The browser scales it up
    into a soft blur that fills the frame until the real photo has loaded."""
    try:
        from PIL import Image
        im = Image.open(ROOT / "img" / "vansh-340.jpg").convert("RGB").resize((12, 15), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=60)
        return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")
    except Exception:
        return ""          # no Pillow: the frame simply stays dark until the photo loads


def lazy_script(name):
    """Copy a partial into js/ and return its address with a content hash, so a
    changed file is never served from an old cache. The page loads these late."""
    text = (PARTIALS / name).read_text(encoding="utf-8")
    out = ROOT / "js" / name
    if not out.exists() or out.read_text(encoding="utf-8") != text:
        out.write_text(text, encoding="utf-8")
    return "js/%s?v=%s" % (name, hashlib.md5(text.encode("utf-8")).hexdigest()[:8])


def partial(name):
    return (PARTIALS / name).read_text(encoding="utf-8")


def environment():
    return Environment(
        loader=FileSystemLoader(str(SITE)),
        autoescape=False,          # content may contain intentional HTML
        keep_trailing_newline=True,
        trim_blocks=False,
        lstrip_blocks=False,
    )


def dated(c):
    """The footer date follows the build, so it can never go stale."""
    return dict(c, meta=dict(c["meta"], last_updated=date.today().strftime("%B %Y")))


def render(content=None):
    c = content if content is not None else load_content()
    tpl = environment().get_template("template.html.j2")

    # section numbers come from the menu, so they can never drift out of step
    by_href = {m["href"]: m.get("num", "") for m in c.get("menu", [])}

    c = dated(c)

    html = tpl.render(
        css=partial("tokens.css") + partial("style.css"),
        app_js=partial("app.js"),
        globe_js=partial("globe.js"),
        scenes_src=lazy_script("scenes.js"),
        figures_src=lazy_script("figures.js"),
        shift_src=lazy_script("shift.js"),
        head_js=partial("head.js"),
        jsonld=build_jsonld(c),
        lqip=portrait_lqip(),
        num=lambda href: by_href.get(href, ""),
        **c,
    )
    return html


def render_paper(content=None):
    """The paper page: the same facts as the main page, plus the story in content.json under "paper"."""
    c = dated(content if content is not None else load_content())
    return environment().get_template("paper.html.j2").render(
        css=partial("tokens.css") + partial("paper.css"),
        head_js=partial("head.js"),
        jsonld=paper_jsonld(c),
        year=date.today().year,
        **c,
    )


def build(content=None):
    """Write both pages and the sitemap date. Used here and by the editor."""
    c = content if content is not None else load_content()
    html, paper = render(c), render_paper(c)
    OUTPUT.write_text(html, encoding="utf-8")
    PAPER.write_text(paper, encoding="utf-8")
    stamp_sitemap(c["meta"]["url"])
    return html, paper


def main():
    for path, html in zip((OUTPUT, PAPER), build()):
        kb = len(html.encode("utf-8")) / 1024
        print(f"built {path.name}  {kb:.0f} KB  ({html.count(chr(10)) + 1} lines)")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001 - surface a readable message to the GUI
        print(f"BUILD FAILED: {exc}", file=sys.stderr)
        raise SystemExit(1)
