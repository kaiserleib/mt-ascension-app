// Content comes from JSON the Wix scraper writes (scraper/scrape_wix.py).
// The app re-reads it on every launch, so the menu, taps and events follow
// the website without an app release. The last good copy is kept for
// offline use.
const FILES = ["site", "menu", "taps", "events", "promos", "meta"];
const KEY = "mag.content.v1";

// On the web the JSON sits next to the app. Inside the store apps the shell
// is bundled, so <meta name="mag-content" content="https://.../"> points at
// the hosted copy and pictures named in the JSON are fetched from there too.
const REMOTE = document.querySelector('meta[name="mag-content"]')?.content || "";

function withRemoteImages(value) {
  if (!REMOTE) return value;
  if (typeof value === "string") return value.startsWith("assets/img/") ? REMOTE + value : value;
  if (Array.isArray(value)) return value.map(withRemoteImages);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withRemoteImages(v)]));
  }
  return value;
}

export async function loadContent(base = REMOTE + "data/") {
  const saved = readSaved();
  const entries = await Promise.all(FILES.map(async (name) => {
    try {
      const res = await fetch(`${base}${name}.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(res.status);
      return [name, withRemoteImages(await res.json())];
    } catch {
      return [name, saved[name] ?? null];
    }
  }));
  const content = Object.fromEntries(entries);
  try { localStorage.setItem(KEY, JSON.stringify(content)); } catch { /* private mode */ }
  return content;
}

function readSaved() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
