import { loadContent } from "./services/content.js";
import { submitOrder, orderStatus, ORDERING_MODE } from "./services/ordering.js";
import { applyPromo } from "./services/promos.js";
import * as push from "./services/notifications.js";

// ------------------------------------------------------------------ state
const STATE_KEY = "mag.state.v1";
const defaults = { cart: [], promo: "", type: "table", table: "", name: "", tip: 0.2,
  orders: [], reminders: [], read: [], notify: false, greeted: false };
const state = { ...defaults, ...load() };
let content = { site: null, menu: null, taps: null, events: null, promos: [], meta: null };

function load() {
  try { return JSON.parse(localStorage.getItem(STATE_KEY)) || {}; } catch { return {}; }
}
function save() {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
  paintChrome();
}

// ---------------------------------------------------------------- helpers
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (text) => String(text ?? "").replace(/[&<>"']/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const money = (n) => "$" + (Number.isInteger(n) ? n : n.toFixed(2));
const cents = (n) => "$" + n.toFixed(2);
const view = $("#view");

const ICONS = {
  home: '<path d="M4 11.5 12 5l8 6.5V20h-5v-5H9v5H4z"/>',
  eat: '<path d="M4 13a8 8 0 0 1 16 0zM3 16h18M5 19h14"/>',
  drink: '<path d="M7 4h10l-1 16H8zM7.4 9h9.2"/>',
  meet: '<path d="M5 6h14v14H5zM5 10h14M9 3v5M15 3v5"/>',
  deal: '<path d="M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01"/>',
  bell: '<path d="M12 3a6 6 0 0 0-6 6v3.5L4 16v1h16v-1l-2-3.5V9a6 6 0 0 0-6-6Zm-2.2 16a2.3 2.3 0 0 0 4.4 0"/>',
};
const icon = (name, size = 21) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

// The site's layered wave divider, drawn in the colour of the band below it.
function wave(color, extra = "") {
  return `<svg class="wave ${extra}" viewBox="0 0 480 34" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 9c40-9 70 8 120 3s80-12 130-4 80 10 120 3 80-9 110-3" fill="none" stroke="${color}" stroke-width="2.5"/>
    <path d="M0 17c44-10 76 7 124 2s84-12 128-3 82 9 122 2 78-8 106-2" fill="none" stroke="${color}" stroke-width="2.5"/>
    <path d="M0 26c46-11 78 6 126 1s86-12 130-3 80 9 120 2 76-8 104-2V34H0z" fill="${color}"/>
  </svg>`;
}

function eventDate(ev) {
  const d = new Date(ev.start);
  const zone = { timeZone: "America/Denver" };
  return {
    day: d.toLocaleDateString("en-US", { ...zone, day: "numeric" }),
    month: d.toLocaleDateString("en-US", { ...zone, month: "short" }),
    weekday: d.toLocaleDateString("en-US", { ...zone, weekday: "long" }),
    long: d.toLocaleDateString("en-US", { ...zone, weekday: "long", month: "long", day: "numeric" }),
    time: d.toLocaleTimeString("en-US", { ...zone, hour: "numeric", minute: "2-digit" }),
  };
}
const upcoming = () => (content.events?.events || [])
  .filter((ev) => new Date(ev.end || ev.start) > new Date());

function cartTotals() {
  const subtotal = state.cart.reduce((sum, line) => sum + line.price * line.qty, 0);
  const promo = applyPromo(inbox(), state.promo, subtotal);
  const afterDiscount = subtotal - promo.discount;
  const tip = Math.round(afterDiscount * state.tip * 100) / 100;
  return { subtotal, promo, tip, total: afterDiscount + tip,
    count: state.cart.reduce((n, line) => n + line.qty, 0) };
}

function inbox() { return push.inbox(content.promos); }
const unread = () => inbox().filter((m) => !state.read.includes(m.id));

// ----------------------------------------------------------------- chrome
function paintChrome() {
  const { count, subtotal } = cartTotals();
  const bar = $("#cartbar");
  const onOrder = location.hash.startsWith("#/order");
  bar.hidden = !count || onOrder;
  document.body.classList.toggle("has-cart", !bar.hidden);
  bar.innerHTML = `<span>View order · ${count} item${count === 1 ? "" : "s"}</span><b>${cents(subtotal)}</b>`;
  $("#bell-dot").hidden = unread().length === 0;
}

function paintTabs(tab) {
  document.querySelectorAll("#tabs a").forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

// ------------------------------------------------------------------ views
function home() {
  const { site, taps } = content;
  const next = upcoming()[0];
  const flagship = taps?.sections?.[0]?.items?.find((b) => /daisy/i.test(b.name)) || taps?.sections?.[0]?.items?.[0];
  const offer = unread()[0] || inbox()[0];
  const maps = "https://maps.apple.com/?q=" + encodeURIComponent(`${site.name}, ${site.address}`);
  return `
  <section class="home-hero">
    <div class="photo" role="img" aria-label="Two people toasting beers on the rooftop"></div>
    <div class="copy">
      <img class="mark" src="assets/img/logo-icon.png" alt="">
      <div class="kicker">Your experience</div>
      <p class="lede">${esc(site.tagline)}</p>
      <div class="cta-row">
        <a class="pill" href="#/taps">Drink up!</a>
        <a class="pill dark" href="#/menu">Eat up!</a>
      </div>
    </div>
    ${wave("#8b9c72")}
  </section>
  <div class="sage-band" style="height:10px"></div>

  ${offer ? `<section class="block">
    <div class="kicker">Just for app guests</div>
    ${dealCard(offer, true)}
  </section>` : ""}

  ${next ? `<section class="block">
    <div class="kicker">Next up</div>
    <a class="card next" href="#/events">
      <img src="${esc(next.image || "assets/img/hero-bar.jpg")}" alt="">
      <div><h3>${esc(next.title)}</h3>
      <div class="when">${eventDate(next).long} · ${eventDate(next).time}</div></div>
    </a>
  </section>` : ""}

  ${flagship ? `<section class="block">
    <div class="kicker" style="color:var(--teal)">What we're drinking</div>
    <a class="card drinking" href="#/taps" style="text-decoration:none">
      <img src="${esc(flagship.image || "assets/img/pint.jpg")}" alt="">
      <div><div class="name">${esc(flagship.name)}</div>
      <div class="stats">${flagship.abv ? `<span>ABV ${flagship.abv}</span>` : ""}${flagship.ibu ? `<span>IBU ${flagship.ibu}</span>` : ""}</div>
      <div class="muted" style="margin-top:6px;font-size:15px">${esc((flagship.notes || []).join(" · "))}</div></div>
    </a>
  </section>` : ""}

  <div style="height:26px"></div>
  ${wave("#db9642")}
  <section class="amber">
    <div class="kicker">Venue &amp; catering</div>
    <p>Epic views and a diverse catering menu. Host your next event on the rooftop.</p>
    <a class="pill" href="${esc(site.links.website)}/venueandcatering" target="_blank" rel="noopener">Learn more</a>
  </section>
  ${wave("#37555b").replace('class="wave "', 'class="wave" style="background:#db9642"')}
  <section class="visit">
    <div class="kicker">Come stay awhile</div>
    <dl>
      <dt>Hours</dt><dd>${esc(site.hours)}<br><span style="opacity:.8;font-size:15px">${esc(content.menu?.served || "")}</span></dd>
      <dt>Find us</dt><dd><a href="${maps}" target="_blank" rel="noopener">${esc(site.address)}</a></dd>
      <dt>Call</dt><dd><a href="tel:+1${esc(site.phone.replace(/\D/g, ""))}">${esc(site.phone)}</a></dd>
    </dl>
    <div class="linkrow">
      <a class="pill small" href="${esc(site.links.giftCards)}" target="_blank" rel="noopener">Gift cards</a>
      ${site.links.instagram ? `<a class="pill small ghost" href="${esc(site.links.instagram)}" target="_blank" rel="noopener">Instagram</a>` : ""}
      ${site.links.review ? `<a class="pill small ghost" href="${esc(site.links.review)}" target="_blank" rel="noopener">Leave a review</a>` : ""}
    </div>
  </section>`;
}

function menu() {
  const { menu } = content;
  const inCart = (id) => state.cart.filter((l) => l.itemId === id).reduce((n, l) => n + l.qty, 0);
  const sections = menu.sections.map((section) => `
    <section class="msec" id="sec-${esc(section.id)}">
      <h2>${esc(section.name)}</h2>
      ${section.notes.map((n) => `<p class="note">${esc(n)}</p>`).join("")}
      ${section.items.map((item) => {
        const n = inCart(item.id);
        const price = item.options.length ? item.options.map((o) => money(o.price)).join(" / ") : money(item.price);
        return `<button class="item" data-item="${esc(item.id)}">
          <span class="nm">${esc(item.name)}${item.advisory ? "*" : ""} <span class="pr">&nbsp;${price}</span></span>
          <span class="add ${n ? "has" : ""}" aria-hidden="true">${n ? n : "+"}</span>
          <span class="ds">${esc(item.description)}</span>
        </button>`;
      }).join("")}
    </section>`).join("");
  const happy = menu.happyHour;
  const extras = menu.sections.flatMap((s) => s.footnotes);
  return `
  <div class="hero" style="background-image:url(assets/img/hero-burger.jpg)">
    <div class="hero-text" style="text-align:right"><div class="big">Pub</div><div class="wide">Fare</div></div>
    ${wave("#fbfaf7")}
  </div>
  <div class="pad" style="padding-top:14px">
    <div class="menu-word">MENU</div>
    <p>${esc(menu.served)}</p>
  </div>
  <nav class="chips" aria-label="Menu sections">
    ${menu.sections.map((s, i) => `<a href="#/menu/${esc(s.id)}" class="${i ? "" : "on"}" data-chip="${esc(s.id)}">${esc(s.name)}</a>`).join("")}
    ${happy ? '<a href="#/menu/happy-hour" data-chip="happy-hour">Happy Hour</a>' : ""}
  </nav>
  ${sections}
  <div class="foot">
    ${extras.length ? `<p><b style="font-weight:500">Extras.</b> ${esc(extras.join(" · "))}</p>` : ""}
    ${menu.advisories.map((a) => `<p>${esc(a)}</p>`).join("")}
  </div>
  ${happy ? `<section class="happy msec" id="sec-happy-hour" style="padding:22px 20px">
    <h2 style="color:#fff">Happy Hour</h2>
    <p style="margin-top:6px">${happy.when.map(esc).join(" · ")}</p>
    ${happy.deals.map((d) => `<div class="deal"><b>${esc(d.deal)} ${esc(d.what)}</b>
      ${d.items.length ? `<span>${d.items.map(esc).join(" · ")}</span>` : ""}</div>`).join("")}
  </section>` : ""}
  <div style="height:20px"></div>`;
}

function taps() {
  const { taps } = content;
  const bands = ["#a92084", "#537f88", "#5d684c"];
  return `
  <div class="hero" style="height:260px;background-image:url(assets/img/hero-taps.jpg);background-position:30% center">
    <div class="hero-tag"><div class="big">What's</div><div class="wide">On tap</div></div>
    ${wave("#a92084")}
  </div>
  ${taps.sections.map((section, i) => `
    ${i ? wave(bands[i % 3]) : ""}
    <div class="band" style="--band:${bands[i % 3]}"><h2>${esc(section.name)}</h2></div>
    ${wave(bands[i % 3], "flip")}
    ${section.items.map((beer) => beer.image ? `
      <article class="beer">
        <div class="glass"><img src="${esc(beer.image)}" alt="" loading="lazy"></div>
        <div><h3>${esc(beer.name)}</h3>
          ${beer.notes?.length ? `<div class="notes">${beer.notes.map(esc).join(" · ")}</div>` : ""}
          <div class="nums">${beer.abv != null ? `<span>${beer.abv}% ABV</span>` : ""}${beer.ibu != null ? `<span>${beer.ibu} IBUs</span>` : ""}</div>
          ${beer.details?.length ? `<div class="more">${beer.details.map(esc).join("<br>")}</div>` : ""}
        </div>
      </article>` : `
      <article class="beer plain">
        <div><h3>${esc(beer.name)}</h3>
        ${beer.details?.length ? `<div class="more">${beer.details.map(esc).join(" · ")}</div>` : ""}</div>
        <div class="nums">${beer.abv != null ? `<span>${beer.abv}%</span>` : ""}${beer.ibu != null ? `<span>${beer.ibu} IBU</span>` : ""}</div>
      </article>`).join("")}
  `).join("")}
  <p class="foot" style="padding-bottom:20px">We brew in-house with Montana grown hops and malt. Most of our beers are named after our favorite trails.</p>`;
}

function events() {
  const list = upcoming();
  if (!list.length) {
    return `<div class="empty"><img src="assets/img/logo-circle.png" alt=""><p>No events on the calendar right now. Check back soon.</p></div>`;
  }
  const [first, ...rest] = list;
  const bell = (ev) => `<button class="toggle ${state.reminders.includes(ev.id) ? "on" : ""}" data-remind="${esc(ev.id)}"
    aria-pressed="${state.reminders.includes(ev.id)}" aria-label="Remind me about ${esc(ev.title)}">${icon("bell", 20)}</button>`;
  const d = eventDate(first);
  return `
  <div class="hero" style="background-image:url(assets/img/hero-bar.jpg)">
    <div class="hero-text"><div class="wide">Meet up</div><div class="big">Events</div></div>
    ${wave("#fbfaf7")}
  </div>
  <article class="card ev">
    <div class="poster" style="background-image:url(${esc(first.image || "assets/img/hero-cheers.jpg")})"></div>
    <div class="body">
      <div class="kicker">${d.weekday === new Date().toLocaleDateString("en-US", { weekday: "long", timeZone: "America/Denver" }) && new Date(first.start) - new Date() < 864e5 ? "Today" : "Next up"}</div>
      <h3 style="margin-top:6px">${esc(first.title)}</h3>
      <div class="when">${d.long} · ${d.time}</div>
      ${first.description ? `<p class="ds">${esc(first.description)}</p>` : ""}
      <div class="row">
        <a class="pill small" href="${esc(first.url)}" target="_blank" rel="noopener">RSVP</a>
        <button class="pill small ghost" data-remind="${esc(first.id)}">${state.reminders.includes(first.id) ? "Reminder set ✓" : "Remind me"}</button>
      </div>
    </div>
  </article>
  <section class="block" style="padding-bottom:0"><div class="kicker">Coming up</div></section>
  ${rest.map((ev) => { const when = eventDate(ev); return `
    <article class="card ev mini" style="margin-top:10px">
      <div class="date"><b>${when.day}</b><span>${when.month}</span></div>
      <a href="${esc(ev.url)}" target="_blank" rel="noopener" style="text-decoration:none">
        <h3>${esc(ev.title)}</h3><div class="when">${when.weekday} · ${when.time}</div></a>
      ${bell(ev)}
    </article>`; }).join("")}
  <div style="height:20px"></div>`;
}

function dealCard(message, compact = false) {
  const isNew = !state.read.includes(message.id);
  const expires = message.expires ? new Date(message.expires) : null;
  return `<article class="card deal-card ${isNew && !compact ? "unread" : ""}" ${compact ? 'style="margin:0"' : ""}>
    <h3>${esc(message.title)}</h3>
    <p>${esc(message.body)}</p>
    ${message.code ? `<div class="code"><b>${esc(message.code)}</b>
      <button class="pill small" data-use="${esc(message.code)}">${state.promo === message.code ? "Applied ✓" : "Use code"}</button></div>` : ""}
    ${expires ? `<div class="exp">Good through ${expires.toLocaleDateString("en-US", { month: "long", day: "numeric" })}${message.minSubtotal ? ` · orders of $${message.minSubtotal}+` : ""}</div>` : ""}
  </article>`;
}

function deals() {
  const messages = inbox();
  const html = `
  <div class="pad" style="padding-top:22px">
    <div class="kicker">Epic deals</div>
    <h1 class="title" style="margin-top:6px">Just for you</h1>
  </div>
  <div class="optin">
    <div><b>Deal alerts</b><span>Get a notification when we send a discount code or announce an event.</span></div>
    <button class="switch" role="switch" aria-checked="${state.notify}" data-notify aria-label="Deal alerts"></button>
  </div>
  ${messages.length ? messages.map((m) => dealCard(m)).join("") : '<div class="empty"><p>No deals right now. Turn on alerts and we\'ll let you know.</p></div>'}
  <div style="height:20px"></div>`;
  // Opening the inbox marks everything as read (after it has been painted).
  queueMicrotask(() => { state.read = [...new Set([...state.read, ...messages.map((m) => m.id)])]; save(); });
  return html;
}

function order() {
  if (!state.cart.length) {
    const last = state.orders[0];
    return `<div class="empty"><img src="assets/img/logo-circle.png" alt="">
      <p>Your order is empty.</p><a class="pill" href="#/menu">See the menu</a>
      ${last ? `<p style="margin-top:22px"><a href="#/status/${esc(last.id)}">Track order ${esc(last.number)}</a></p>` : ""}</div>`;
  }
  const t = cartTotals();
  const tips = [0, 0.15, 0.2, 0.25];
  return `
  <div class="pad" style="padding-top:22px">
    <div class="kicker">Eat up</div>
    <h1 class="title" style="margin-top:6px">Your order</h1>
    ${state.cart.map((line) => `<div class="line">
      <span class="nm">${esc(line.name)}</span>
      <span class="qty"><button data-dec="${esc(line.key)}" aria-label="One fewer ${esc(line.name)}">−</button><span>${line.qty}</span><button data-inc="${esc(line.key)}" aria-label="One more ${esc(line.name)}">+</button></span>
      <span class="sub">${[line.option, cents(line.price * line.qty), line.note && `“${line.note}”`].filter(Boolean).map(esc).join(" · ")}</span>
    </div>`).join("")}
    <p style="margin-top:12px"><a href="#/menu" style="color:var(--magenta);font-weight:500">+ Add more</a></p>

    <div class="field"><span>How are you joining us?</span>
      <div class="seg">
        <button data-type="table" aria-pressed="${state.type === "table"}">At my table</button>
        <button data-type="pickup" aria-pressed="${state.type === "pickup"}">Pickup</button>
      </div>
    </div>
    <label class="field"><span>Name</span><input id="f-name" autocomplete="given-name" value="${esc(state.name)}" placeholder="Name for the order"></label>
    ${state.type === "table" ? `<label class="field"><span>Table number</span><input id="f-table" inputmode="numeric" value="${esc(state.table)}" placeholder="On the card at your table"></label>` : ""}

    <div class="field"><span>Discount code</span>
      <div class="promo-row"><input id="f-promo" autocapitalize="characters" autocomplete="off" value="${esc(state.promo)}" placeholder="Enter code">
      <button class="pill small" data-apply style="min-height:48px">Apply</button></div>
      ${state.promo ? (t.promo.ok ? `<p class="ok">${esc(t.promo.promo.code)} applied: ${esc(t.promo.promo.title)}</p>` : `<p class="err">${esc(t.promo.reason)}</p>`) : ""}
    </div>

    <div class="field"><span>Tip the crew</span>
      <div class="seg">${tips.map((p) => `<button data-tip="${p}" aria-pressed="${state.tip === p}">${p ? p * 100 + "%" : "None"}</button>`).join("")}</div>
    </div>

    <div class="totals">
      <div><span>Subtotal</span><span>${cents(t.subtotal)}</span></div>
      ${t.promo.ok ? `<div class="off"><span>${esc(t.promo.promo.code)}</span><span>−${cents(t.promo.discount)}</span></div>` : ""}
      ${t.tip ? `<div><span>Tip</span><span>${cents(t.tip)}</span></div>` : ""}
      <div class="grand"><span>Total</span><span>${cents(t.total)}</span></div>
    </div>
    <p id="order-err" class="err" hidden></p>
    <button class="pill block" data-place style="margin-top:18px">Place order <span class="num">${cents(t.total)}</span></button>
    ${ORDERING_MODE === "mock" ? `<p class="notice"><b style="font-weight:500">Preview build.</b> Ordering is a demonstration: nothing is sent to the kitchen and no card is charged.${content.site.links.toastOrdering ? ` To order for real today, <a href="${esc(content.site.links.toastOrdering)}" target="_blank" rel="noopener">order to-go on Toast</a>.` : ""}</p>` : ""}
  </div>`;
}

function status(id) {
  const placed = state.orders.find((o) => o.id === id);
  if (!placed) return `<div class="empty"><p>We couldn't find that order.</p><a class="pill" href="#/menu">See the menu</a></div>`;
  const stages = orderStatus(placed);
  return `
  <div class="pad" style="padding-top:22px">
    <div class="kicker">Thanks${placed.name ? ", " + esc(placed.name) : ""}!</div>
    <h1 class="title" style="margin-top:6px">Order ${esc(placed.number)}</h1>
    <p style="margin-top:8px">${placed.type === "table" ? `Table ${esc(placed.table)}` : "Pickup at the bar"} · ${cents(placed.total)}</p>
    <div class="steps">${stages.map((s, i) => `<div class="step ${s.state}"><i>${s.state === "done" ? "✓" : i + 1}</i><div><b>${esc(s.label)}</b><span>${esc(s.detail)}</span></div></div>`).join("")}</div>
    ${placed.lines.map((l) => `<div class="line"><span class="nm">${l.qty} × ${esc(l.name)}</span><span>${cents(l.price * l.qty)}</span>${l.option ? `<span class="sub">${esc(l.option)}</span>` : ""}</div>`).join("")}
    ${ORDERING_MODE === "mock" ? '<p class="notice"><b style="font-weight:500">Preview build.</b> This order was not sent to the kitchen; the steps above advance on a timer.</p>' : ""}
    <a class="pill block ghost" href="#/menu" style="margin-top:18px">Back to the menu</a>
  </div>`;
}

// ------------------------------------------------------------------ sheet
function openItem(id) {
  const item = content.menu.sections.flatMap((s) => s.items).find((i) => i.id === id);
  if (!item) return;
  let option = item.options[0] || null;
  let qty = 1;
  const root = $("#sheet-root");
  const paint = () => {
    const price = (option ? option.price : item.price) * qty;
    root.innerHTML = `<div class="scrim" data-close><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(item.name)}"><div class="inner">
      <button class="close" data-close aria-label="Close" style="right:0;top:-6px">×</button>
      <h2>${esc(item.name)}</h2>
      <p class="ds">${esc(item.description)}</p>
      ${item.options.length ? `<div class="field"><span>Size</span><div class="seg">${item.options.map((o, i) => `<button data-opt="${i}" aria-pressed="${o === option}">${esc(o.label)} · ${money(o.price)}</button>`).join("")}</div></div>` : ""}
      <label class="field"><span>Special requests</span><textarea id="f-note" rows="2" placeholder="Sauce choice, allergies, substitutions">${esc($("#f-note")?.value || "")}</textarea></label>
      ${item.advisory ? `<p class="muted" style="margin-top:10px;font-size:14px">${esc(content.menu.advisories[0] || "")}</p>` : ""}
      <div class="bottom">
        <span class="qty"><button data-q="-1" aria-label="Fewer">−</button><span>${qty}</span><button data-q="1" aria-label="More">+</button></span>
        <button class="pill" data-add>Add <span class="num">${cents(price)}</span></button>
      </div>
    </div></div></div>`;
  };
  root.onclick = (event) => {
    const el = event.target.closest("[data-opt],[data-q],[data-add],[data-close]");
    if (!el) return;
    if (el.dataset.close !== undefined) {
      if (el.classList.contains("scrim") && event.target !== el) return;
      root.innerHTML = ""; return;
    }
    if (el.dataset.opt) { option = item.options[+el.dataset.opt]; paint(); }
    if (el.dataset.q) { qty = Math.max(1, qty + +el.dataset.q); paint(); }
    if (el.dataset.add !== undefined) {
      const note = $("#f-note").value.trim();
      const key = [item.id, option?.label || "", note].join("|");
      const existing = state.cart.find((l) => l.key === key);
      if (existing) existing.qty += qty;
      else state.cart.push({ key, itemId: item.id, name: item.name, option: option?.label || "",
        price: option ? option.price : item.price, qty, note });
      root.innerHTML = "";
      save(); render(false);
    }
  };
  paint();
}

// ------------------------------------------------------------- push banner
function present(message) {
  const root = $("#push-root");
  root.innerHTML = `<button class="push"><img src="assets/icons/icon-192.png" alt="">
    <div><small>Mt Ascension · now</small><b>${esc(message.title)}</b><span>${esc(message.body)}</span></div></button>`;
  const dismiss = () => { root.innerHTML = ""; };
  root.firstChild.onclick = () => { dismiss(); location.hash = "#/deals"; };
  setTimeout(dismiss, 7000);
  push.systemNotify(message);
  paintChrome();
}

// ----------------------------------------------------------------- router
const ROUTES = { "": [home, "home"], menu: [menu, "menu"], taps: [taps, "taps"],
  events: [events, "events"], deals: [deals, "deals"], order: [order, "menu"], status: [status, "menu"] };
let timer = null;

function render(scroll = true) {
  const [, name = "", arg] = location.hash.split("/");
  const [fn, tab] = ROUTES[name] || ROUTES[""];
  const keep = window.scrollY;
  view.innerHTML = fn(arg);
  paintTabs(tab);
  paintChrome();
  clearInterval(timer);
  if (name === "status") timer = setInterval(() => { view.innerHTML = status(arg); }, 2000);
  if (name === "menu" && arg && scroll) {
    document.getElementById("sec-" + arg)?.scrollIntoView();
    markChip(arg);
  } else {
    window.scrollTo(0, scroll ? 0 : keep);
  }
}

function markChip(id) {
  document.querySelectorAll(".chips a").forEach((a) => a.classList.toggle("on", a.dataset.chip === id));
  $(".chips a.on")?.scrollIntoView({ inline: "center", block: "nearest" });
}

let ticking = false;
window.addEventListener("scroll", () => {
  if (ticking || !location.hash.startsWith("#/menu")) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const current = [...document.querySelectorAll(".msec")].filter((s) => s.getBoundingClientRect().top < 160).pop();
    if (current) {
      const id = current.id.replace("sec-", "");
      if ($(".chips a.on")?.dataset.chip !== id) markChip(id);
    }
  });
}, { passive: true });

view.addEventListener("click", async (event) => {
  const el = event.target.closest("[data-item],[data-inc],[data-dec],[data-type],[data-tip],[data-apply],[data-place],[data-use],[data-remind],[data-notify],[data-chip]");
  if (!el) return;
  const d = el.dataset;
  const keepForm = () => {
    if ($("#f-name")) state.name = $("#f-name").value.trim();
    if ($("#f-table")) state.table = $("#f-table").value.trim();
  };
  keepForm();
  if (d.chip) {
    event.preventDefault();
    history.replaceState(null, "", "#/menu/" + d.chip);
    document.getElementById("sec-" + d.chip)?.scrollIntoView({ behavior: "smooth" });
    markChip(d.chip);
    return;
  }
  if (d.item) return openItem(d.item);
  if (d.inc || d.dec) {
    const line = state.cart.find((l) => l.key === (d.inc || d.dec));
    line.qty += d.inc ? 1 : -1;
    state.cart = state.cart.filter((l) => l.qty > 0);
  }
  if (d.type) state.type = d.type;
  if (d.tip) state.tip = +d.tip;
  if (d.apply !== undefined) { state.promo = $("#f-promo").value.trim().toUpperCase(); }
  if (d.use) {
    state.promo = d.use;
    save();
    if (state.cart.length) location.hash = "#/order"; else render(false);
    return;
  }
  if (d.remind) {
    const on = state.reminders.includes(d.remind);
    state.reminders = on ? state.reminders.filter((x) => x !== d.remind) : [...state.reminders, d.remind];
    if (!on) await push.askPermission();
  }
  if (d.notify !== undefined) {
    state.notify = !state.notify;
    if (state.notify) {
      await push.askPermission();
      save(); render(false);
      setTimeout(() => present({ id: "welcome", title: "Deal alerts are on",
        body: "This is how a deal from Mt Ascension will arrive." }), 600);
      return;
    }
  }
  if (d.place !== undefined) {
    const problem = !state.name ? "Add a name for the order."
      : state.type === "table" && !state.table ? "Add your table number so we can find you." : "";
    if (problem) {
      save();
      const err = $("#order-err");
      err.textContent = problem; err.hidden = false;
      (state.name ? $("#f-table") : $("#f-name")).focus();
      return;
    }
    el.disabled = true; el.textContent = "Sending…";
    const t = cartTotals();
    const placed = await submitOrder({ lines: state.cart, type: state.type, table: state.table,
      name: state.name, promo: t.promo.ok ? state.promo : "", subtotal: t.subtotal,
      discount: t.promo.discount, tip: t.tip, total: t.total });
    state.orders = [placed, ...state.orders].slice(0, 10);
    state.cart = []; state.promo = "";
    save();
    location.hash = "#/status/" + placed.id;
    return;
  }
  save();
  render(false);
});

// ------------------------------------------------------------------- boot
document.querySelectorAll("[data-ico]").forEach((el) => { el.innerHTML = icon(el.dataset.ico); });

async function boot() {
  content = await loadContent();
  if (!content.menu || !content.site) {
    view.innerHTML = `<div class="empty"><img src="assets/img/logo-circle.png" alt=""><p>We couldn't load the menu. Check your connection and try again.</p><button class="pill" onclick="location.reload()">Try again</button></div>`;
    return;
  }
  content.promos = content.promos || [];
  window.addEventListener("hashchange", () => render());
  render();
  push.listen((message) => { render(false); present(message); });
  // First launch: show what a deal notification looks like.
  const newest = unread()[0];
  if (!state.greeted && newest) {
    state.greeted = true; save();
    setTimeout(() => present(newest), 2500);
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}
boot();
