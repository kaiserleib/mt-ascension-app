#!/usr/bin/env python3
"""Keep the app's content in step with mtascension.com (a Wix site).

Reads the public pages, writes app/data/*.json and downloads the pictures
those files point at. Run it on a schedule; the app re-reads the JSON every
time it opens, so a menu edit in Wix reaches phones without an app release.

    python3 scraper/scrape_wix.py            # scrape the live site
    python3 scraper/scrape_wix.py --check    # scrape, report changes, write nothing
    python3 scraper/scrape_wix.py --from-dir saved_pages/   # parse saved HTML

Exit code 2 means a page parsed to something implausible (for example a
menu with almost no items). Nothing is written in that case, so the app
keeps the last good copy.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import json
import re
import sys
from pathlib import Path

import wixpage

SITE = "https://www.mtascension.com"
ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "app" / "data"
IMG = ROOT / "app" / "assets" / "img"
PAGES = {"home": "", "menu": "breweryeats", "taps": "ontap", "events": "events",
         "contact": "contact"}
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0 Safari/537.36")
WIX_EVENTS_APP = "140603ad-af8d-84a5-2c80-a0f60cb47351"
PRICE = re.compile(r"(\$\s?\d+(\.\d{1,2})?\s*/?\s*)+")
FOOTER = "EAT UP! ORDER WITH US"

# Brand pictures for V1, by Wix media id. These are the site's own creative;
# they change rarely, so they are named here instead of being rediscovered.
BRAND_IMAGES = {
    "logo": "5a1b16_c7312d6cfb0e457e93439ab18aef59f0~mv2.png",
    "logo-icon": "5a1b16_4af21a8d0cb04708a66465234e4c31cd~mv2.png",
    "logo-circle": "5a1b16_deeb8c801d864302bd1ce09e081b0651~mv2.png",
    "hero-rooftop": "d13312_3381e16fa3fe4b1da810e04797044a8d~mv2.jpg",
    "hero-burger": "d13312_ef2c448a84144177a81eb1c7c6bd98ca~mv2.jpeg",
    "hero-taps": "d13312_ee747230914442cba1f9e97a9801d342~mv2.jpg",
    "hero-cheers": "d13312_bd7012e1ca5f4b69a9407c3f4050dd1d~mv2.jpg",
    "hero-bar": "d13312_70d0a92538aa4f5985d2871bdf91ce3c~mv2.jpg",
    "building": "5a1b16_8b75eb34d7914fff94caa300c28d77e6~mv2.jpg",
    "pint": "d13312_fed43367e108413991f64d1e47703df1~mv2.jpg",
    "wings": "d13312_05b22cc9f775417a98e457ee8f80e1ac~mv2.jpg",
    "deck": "d13312_b628a54ac0d442e0ae9d57ac342176a2~mv2.jpg",
}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("'", "")).strip("-")


def title_case(text: str) -> str:
    """The site mixes ALL CAPS and Title Case names; settle on one."""
    small = {"a", "an", "and", "at", "of", "or", "the", "with", "&"}
    words = re.sub(r"\s*-\s+", "-", text).split()
    out = []
    for i, word in enumerate(words):
        low = word.lower()
        if i and low in small:
            out.append(low)
        elif low in {"ipa", "bbq", "blt"}:
            out.append(word.upper())
        else:
            out.append("-".join(p[:1].upper() + p[1:].lower() for p in word.split("-")))
    return " ".join(out)


# --------------------------------------------------------------------- menu

def parse_prices(text: str) -> list[float]:
    return [float(p) for p in re.findall(r"\$\s?(\d+(?:\.\d{1,2})?)", text)]


def parse_menu(page: str) -> dict:
    blocks, _ = wixpage.parse(page)
    texts = [b.text for b in blocks]
    start = next((i for i, t in enumerate(texts) if t.upper() == "MENU"), 0)
    end = next((i for i, t in enumerate(texts) if i > start and t.upper() == "DOWNLOAD MENU"),
               len(blocks))
    sections: list[dict] = []
    current = None
    last_item = None
    preamble: list[str] = []
    for block in blocks[start + 1:end]:
        text = block.text
        if block.tag == "a":
            continue
        if block.tag.startswith("h") and block.font == "font_2":
            if any(PRICE.fullmatch(p) for p in block.parts) or "ASK ABOUT" in text.upper() \
                    or "SPECIAL" in text.upper():
                preamble.append(text)
                continue
            current = {"id": slug(text), "name": title_case(text), "notes": [], "items": [],
                       "footnotes": []}
            sections.append(current)
            last_item = None
            continue
        if current is None:
            preamble.append(text)
            continue
        price_at = next((i for i, p in enumerate(block.parts) if PRICE.fullmatch(p)), None)
        if price_at:  # a name, then its price, in one component
            raw_name = " ".join(block.parts[:price_at])
            prices = parse_prices(" ".join(block.parts[price_at:]))
            sizes = re.search(r"\(\s*([^()]+/[^()]+)\)", raw_name)
            name = wixpage.tidy(re.sub(r"\([^()]*\)", "", raw_name))
            marks = re.search(r"\*+$", name)
            name = name.rstrip("* ")
            labels = [s.strip() for s in sizes.group(1).split("/")] if sizes else []
            if len(labels) != len(prices):
                labels = ["Small", "Large"] if len(prices) == 2 else \
                    [f"Option {i + 1}" for i in range(len(prices))]
            last_item = {
                "id": f"{current['id']}--{slug(name)}",
                "name": title_case(name),
                "description": "",
                "price": prices[0],
                "options": ([{"label": l, "price": p} for l, p in zip(labels, prices)]
                            if len(prices) > 1 else []),
                "advisory": bool(marks),
            }
            current["items"].append(last_item)
        elif last_item is not None and not last_item["description"]:
            last_item["description"] = text
        elif last_item is None:
            current["notes"].append(text)
        else:
            current["footnotes"].extend(wixpage.tidy(p) for p in block.parts)

    happy = parse_happy_hour(blocks[end:])
    advisories = [n for s in sections for n in s["footnotes"] if n.startswith("*")]
    for section in sections:
        section["footnotes"] = [n for n in section["footnotes"] if not n.startswith("*")]
    served = next((t for t in texts if t.lower().startswith("food served")), "")
    pdf = next((h for t, h in wixpage.links(page) if t.upper() == "DOWNLOAD MENU"), "")
    return {"served": served, "pdf": pdf, "sections": sections, "advisories": advisories,
            "happyHour": happy}


def parse_happy_hour(blocks: list) -> dict | None:
    at = next((i for i, b in enumerate(blocks) if "HAPPY HOUR" in b.text.upper()), None)
    if at is None:
        return None
    deals, when = [], []
    for block in blocks[at + 1:]:
        if block.text.upper().startswith(FOOTER):
            break
        if block.tag.startswith("h"):
            deals.append({"deal": block.parts[0], "what": title_case(" ".join(block.parts[1:])),
                          "items": []})
        elif deals:
            deals[-1]["items"].extend(title_case(p) for p in block.parts)
        else:
            when.extend(block.parts)
    return {"when": when, "deals": deals}


# --------------------------------------------------------------------- taps

def parse_taps(page: str) -> dict:
    blocks, images = wixpage.parse(page)
    texts = [b.text for b in blocks]
    start = next((i for i, t in enumerate(texts) if t.upper() == "ON TAP" and
                  blocks[i].tag.startswith("h")), 0)
    end = next((i for i, t in enumerate(texts) if i > start and t.upper().startswith(FOOTER)),
               len(blocks))
    body = blocks[start + 1:end]
    heads = [b for b in body if b.tag.startswith("h")]

    def is_drink(i: int) -> bool:
        return i + 1 < len(body) and body[i + 1].tag == "p" and "ABV" in body[i + 1].text

    # A heading the page repeats is kept only where it last appears: Wix
    # leaves a stray "SEASONAL" label above the flagships in the markup.
    last_seen = {b.text.upper(): id(b) for b in heads}
    sections: list[dict] = []
    current = None
    for i, block in enumerate(body):
        if not block.tag.startswith("h"):
            continue
        text = block.text
        if is_drink(i):
            if current is None:
                current = {"id": "on-tap", "name": "On Tap", "items": []}
                sections.append(current)
            current["items"].append(parse_beer(text, body[i + 1].parts, images))
        elif current and re.search(r"wine|cider|cocktail|spirit|n/?a\b", current["name"], re.I) \
                and len(text.split()) <= 6:
            current["items"].append({"id": slug(text), "name": title_case(text)})
        elif len(text.split()) <= 4 and last_seen[text.upper()] == id(block):
            current = {"id": slug(text), "name": title_case(text), "items": []}
            sections.append(current)
    return {"sections": [s for s in sections if s["items"]]}


def parse_beer(name: str, parts: list[str], images: list[dict]) -> dict:
    joined = " | ".join(parts)
    abv = re.search(r"(\d+(?:\.\d+)?)\s*%\s*ABV", joined)
    ibu = re.search(r"(\d+)\s*IBU", joined)
    notes, extra = [], []
    for part in parts:
        if "ABV" in part or "IBU" in part:
            continue
        if "+" in part and not notes:
            notes = [title_case(n.strip()) for n in part.split("+")]
        else:
            extra.append(part)
    def squash(text: str) -> str:
        return re.sub(r"[^a-z0-9]", "", text.lower())

    words = name.split()
    keys = [squash(" ".join(words[:2]))] + ([squash(words[0])] if len(words[0]) >= 6 else [])
    image = next((im["id"] for key in keys for im in images if key and key in squash(im["alt"])),
                 None)
    return {"id": slug(name), "name": title_case(name),
            "abv": float(abv.group(1)) if abv else None,
            "ibu": int(ibu.group(1)) if ibu else None,
            "notes": notes, "details": extra, "image": image}


# ------------------------------------------------------------------- events

def parse_events(page: str) -> dict:
    warm = wixpage.warmup_data(page).get("appsWarmupData", {}).get(WIX_EVENTS_APP, {})
    events = []
    for widget in warm.values():
        dates = (widget.get("dates") or {}).get("events", {})
        for ev in (widget.get("events") or {}).get("events", []):
            config = ev.get("scheduling", {}).get("config", {})
            local = dates.get(ev["id"], {})
            image = ev.get("mainImage") or {}
            events.append({
                "id": ev["id"],
                "slug": ev.get("slug", ""),
                "title": ev.get("title", "").strip(),
                "description": (ev.get("description") or "").strip(),
                "start": local.get("startDateISOFormatNotUTC") or config.get("startDate"),
                "end": local.get("endDateISOFormatNotUTC") or config.get("endDate"),
                "when": ev.get("scheduling", {}).get("formatted", ""),
                "location": (ev.get("location") or {}).get("name", ""),
                "url": f"{SITE}/event-details/{ev.get('slug', '')}",
                "image": image.get("id"),
            })
    events.sort(key=lambda e: e["start"] or "")
    seen, unique = set(), []
    for ev in events:
        if ev["id"] not in seen:
            seen.add(ev["id"])
            unique.append(ev)
    return {"events": unique}


# --------------------------------------------------------------------- site

def parse_site(home: str, contact: str, menu_page: str) -> dict:
    blocks, _ = wixpage.parse(contact)
    hours = next((b.text for b in blocks if b.tag == "h3" and re.search(r"\d\s*(am|pm)", b.text, re.I)), "")
    phone = next((b.text for b in blocks if re.fullmatch(r"[\d.\-() ]{10,}", b.text)), "")
    all_links = wixpage.links(home) + wixpage.links(menu_page)

    def link(pattern: str) -> str:
        return next((h for _, h in all_links if re.search(pattern, h)), "")

    home_blocks, _ = wixpage.parse(home)
    tagline = next((b.text for b in home_blocks if b.text.startswith("A community-enhanced")), "")
    return {
        "name": "Mt Ascension Gastropub",
        "tagline": tagline,
        "phone": phone,
        "address": "317 Cruse Ave, Helena, MT 59601",
        "hours": hours,
        "links": {
            "website": SITE,
            "toastOrdering": link(r"order\.toasttab\.com/online/"),
            "giftCards": link(r"toasttab\.com/egiftcards"),
            "newsletter": link(r"marketing-signup"),
            "review": link(r"g\.page/"),
            "instagram": link(r"instagram\.com"),
            "facebook": link(r"facebook\.com"),
        },
    }


# ------------------------------------------------------------------- output

def fetch(session, url: str) -> bytes:
    response = session.get(url, headers={"User-Agent": UA}, timeout=40)
    response.raise_for_status()
    return response.content


def save_image(session, media_id: str, name: str, max_px: int) -> str:
    """Download a Wix picture, shrink it, return its path relative to app/."""
    from PIL import Image

    IMG.mkdir(parents=True, exist_ok=True)
    existing = list(IMG.glob(f"{name}.*"))
    marker = IMG / ".sources.json"
    sources = json.loads(marker.read_text()) if marker.exists() else {}
    if existing and sources.get(name) == media_id:
        return f"assets/img/{existing[0].name}"
    raw = fetch(session, f"https://static.wixstatic.com/media/{media_id}")
    picture = Image.open(io.BytesIO(raw))
    picture.thumbnail((max_px, max_px))
    for old in existing:
        old.unlink()
    if picture.mode in ("RGBA", "LA", "P"):
        target = IMG / f"{name}.png"
        picture.convert("RGBA").save(target, optimize=True)
    else:
        target = IMG / f"{name}.jpg"
        picture.convert("RGB").save(target, quality=82, optimize=True, progressive=True)
    sources[name] = media_id
    marker.write_text(json.dumps(sources, indent=1, sort_keys=True))
    return f"assets/img/{target.name}"


def menu_changes(old: dict, new: dict) -> list[str]:
    def flat(menu):
        return {i["id"]: i for s in menu.get("sections", []) for i in s["items"]}
    before, after = flat(old), flat(new)
    notes = [f"added: {after[k]['name']}" for k in after.keys() - before.keys()]
    notes += [f"removed: {before[k]['name']}" for k in before.keys() - after.keys()]
    for key in after.keys() & before.keys():
        if before[key]["price"] != after[key]["price"]:
            notes.append(f"price: {after[key]['name']} ${before[key]['price']:g} -> "
                         f"${after[key]['price']:g}")
        elif before[key] != after[key]:
            notes.append(f"edited: {after[key]['name']}")
    return sorted(notes)


def validate(menu: dict, taps: dict, events: dict) -> list[str]:
    problems = []
    items = sum(len(s["items"]) for s in menu["sections"])
    if items < 10:
        problems.append(f"menu has only {items} items")
    if any(i["price"] <= 0 for s in menu["sections"] for i in s["items"]):
        problems.append("a menu item has no price")
    if sum(len(s["items"]) for s in taps["sections"]) < 3:
        problems.append("tap list has fewer than 3 drinks")
    if not isinstance(events.get("events"), list):
        problems.append("events did not parse")
    return problems


def main() -> int:
    args = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    args.add_argument("--check", action="store_true", help="report changes, write nothing")
    args.add_argument("--from-dir", help="read <name>.html files instead of the live site")
    args.add_argument("--no-images", action="store_true")
    opts = args.parse_args()

    import requests
    session = requests.Session()
    pages = {}
    for key, path in PAGES.items():
        if opts.from_dir:
            name = path or "home"
            pages[key] = (Path(opts.from_dir) / f"{name}.html").read_text(errors="ignore")
        else:
            pages[key] = fetch(session, f"{SITE}/{path}").decode("utf8", "ignore")

    menu = parse_menu(pages["menu"])
    taps = parse_taps(pages["taps"])
    events = parse_events(pages["events"])
    site = parse_site(pages["home"], pages["contact"], pages["menu"])

    problems = validate(menu, taps, events)
    if problems:
        print("Not writing; the scrape looks wrong:", *problems, sep="\n  ", file=sys.stderr)
        return 2

    old_menu = json.loads((DATA / "menu.json").read_text()) if (DATA / "menu.json").exists() else {}
    changes = menu_changes(old_menu, menu) if old_menu else []
    counts = (f"{sum(len(s['items']) for s in menu['sections'])} menu items, "
              f"{sum(len(s['items']) for s in taps['sections'])} drinks, "
              f"{len(events['events'])} events")
    print(counts)
    for note in changes:
        print("  menu", note)
    if opts.check:
        return 0

    if not opts.no_images:
        brand = {name: save_image(session, media, name, 1400 if name.startswith("hero") else 900)
                 for name, media in BRAND_IMAGES.items()}
        site["images"] = brand
        for section in taps["sections"]:
            for drink in section["items"]:
                if drink.get("image"):
                    drink["image"] = save_image(session, drink["image"], f"beer-{drink['id']}", 500)
        cache: dict[str, str] = {}
        for ev in events["events"]:
            media = ev.get("image")
            if media:
                if media not in cache:
                    cache[media] = save_image(session, media, f"event-{slug(ev['title'])}", 900)
                ev["image"] = cache[media]
    else:
        previous = json.loads((DATA / "site.json").read_text()) if (DATA / "site.json").exists() else {}
        site["images"] = previous.get("images", {})

    DATA.mkdir(parents=True, exist_ok=True)
    payloads = {"menu": menu, "taps": taps, "events": events, "site": site}
    hashes = {}
    for name, payload in payloads.items():
        text = json.dumps(payload, indent=1, ensure_ascii=False, sort_keys=True)
        hashes[name] = hashlib.sha256(text.encode()).hexdigest()[:12]
        (DATA / f"{name}.json").write_text(text + "\n")
    meta_path = DATA / "meta.json"
    meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    if meta.get("hashes") != hashes:
        meta["changedAt"] = now
    meta.update({"checkedAt": now, "hashes": hashes, "source": SITE})
    if changes:
        meta["lastMenuChanges"] = {"at": now, "changes": changes}
    meta_path.write_text(json.dumps(meta, indent=1, sort_keys=True) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
