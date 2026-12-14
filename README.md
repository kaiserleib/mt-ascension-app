# Mt Ascension Gastropub app

A guest app for Mt Ascension Gastropub (317 Cruse Ave, Helena): the menu,
what's on tap, events, ordering from the table, and deals with discount
codes. It follows mtascension.com by scraping it, so Bex keeps editing Wix
and the app keeps up.

**Status: V1 preview.** Browsing is real and comes from the live site.
Ordering and push notifications are mocked end to end; `docs/PHASE2.md`
says what plugging them in takes.

## Run it

```bash
python3 -m http.server 8765 --directory app    # then open http://localhost:8765
python3 scraper/scrape_wix.py                  # refresh content from the website
python3 -m unittest discover tests             # scraper tests
```

- `http://localhost:8765/` is the guest app. On a phone, "Add to Home
  Screen" installs it (it is a PWA: manifest, icons, offline copy).
- `http://localhost:8765/admin.html` is the staff console mock. "Send"
  reaches copies of the app open in the same browser, which is enough to
  show compose → notification → inbox → code applied at checkout.

No build step and no Node needed: the app is plain HTML, CSS and JavaScript
modules. The scraper needs Python 3.10+ with `requests` and `Pillow`.

## How it stays current

`scraper/scrape_wix.py` reads five public pages and writes `app/data/`:

| File | From | Holds |
|---|---|---|
| `menu.json` | `/breweryeats` | sections, items, prices, sizes, notes, happy hour |
| `taps.json` | `/ontap` | flagships, seasonals, wines and ciders, ABV/IBU |
| `events.json` | `/events` | the next 18 Wix Events, with posters |
| `site.json` | `/`, `/contact` | hours, phone, links, brand pictures |
| `meta.json` | | when it last checked, when content last changed, the last menu diff |

The app fetches those files every time it opens (network first, last good
copy offline), so a menu edit in Wix reaches phones on the next scrape with
no app release. Run the scraper on a schedule, hourly is plenty, and publish
`app/`.

Things to know about the scraper:

- It reads Wix's server-rendered HTML, so it depends on how the pages are
  built: a menu item is a name and a price in one text box followed by a
  description box; section titles use the theme's Heading 2. If Bex
  restructures a page, `validate()` refuses to write a menu with fewer than
  10 items or a tap list with fewer than 3, and the app keeps the last good
  copy. `--check` reports what would change without writing.
- The tap list has no prices on the website, so drinks are shown but can't
  be ordered yet. Toast's menu fixes that in phase 2.
- Events come from the JSON Wix Events embeds in the page: the next 18.
- `app/data/promos.json` is not scraped. It is the deals list, edited by
  hand in V1. **The two codes in it are samples; replace them with real
  offers before anyone outside sees the app.**

## What is mocked

| Feature | V1 | Where |
|---|---|---|
| Ordering | Cart, sizes, notes, table or pickup, tip, order number and a status screen that advances on a timer. Nothing is sent or charged, and the screens say so. | `app/js/services/ordering.js` |
| Discount codes | Checked on the phone against `promos.json` and staff-sent deals. | `app/js/services/promos.js` |
| Push notifications | In-app banner styled as a notification, a real browser notification when permission is granted, an inbox, an opt-in switch. Delivery is same-browser only. | `app/js/services/notifications.js`, `app/admin.html` |
| Event reminders | The bell remembers the choice; nothing is scheduled. | `app/js/app.js` |
| Store apps | Not built. `capacitor.config.json` is the starting point. | `docs/PHASE2.md` |

## Layout

```
app/                 the web app (also the Capacitor webDir)
  index.html  css/app.css  js/app.js  js/services/*
  admin.html         staff console mock
  data/              JSON the scraper writes, plus promos.json
  assets/            fonts, pictures and icons taken from mtascension.com
scraper/             scrape_wix.py and its Wix page reader
tests/               scraper tests
docs/PHASE2.md       ordering, push, hosting and the two stores
```

The look comes from the website: its fonts (Bison, Douglas Rutland
Extended, Austral Slab, Rubik), its magenta, slate, sage, teal and amber,
its pill buttons and wave dividers, and its photos.
