# Phase 2: making the mocks real

V1 keeps every mocked feature behind one small module so the screens don't
change when the real thing arrives. This is what each one needs. Items
marked **confirm** are things I have not verified against the vendor.

## Decisions needed first

1. **Where the web app is hosted.** Any static host works. It also serves
   `data/*.json` to the store apps, so it needs a stable URL (for example
   `app.mtascension.com`).
2. **Who owns the store accounts.** Apple Developer Program ($99 a year)
   and Google Play Console ($25 once), ideally in the gastropub's name, not
   Kaiser's, so the listing belongs to the business.
3. **How orders should reach the kitchen.** See Ordering.

## Ordering (Toast)

The restaurant runs Toast; the site's "Order to-go" button already goes to
Toast online ordering. Two routes:

- **Hand-off (days).** "Place order" opens Toast's own ordering page.
  Payment, kitchen tickets and discounts are all Toast's. The cart built in
  the app is not carried over, so in this route the app's cart should be
  removed and the menu's "+" should become "Order on Toast".
- **Integrated (weeks, needs Toast's approval).** A small backend holds the
  Toast API credentials and (1) syncs the menu, with real modifiers and
  drink prices, (2) prices and submits orders, (3) receives status
  updates. **Confirm** with Toast which API access the account can get:
  writing orders through the API has historically needed partner or
  custom-integration approval, and taking card payments in our own app has
  its own requirements. The Toast invite Bex sent is the place to ask.

`app/js/services/ordering.js` is the seam: `submitOrder(order)` and
`orderStatus(order)`. The order object already carries lines, sizes, notes,
table or pickup, name, promo code and tip.

Once Toast's menu is the source for ordering, keep the Wix scrape for
events, taps and copy, and match items by name so the app shows Wix's
descriptions with Toast's prices. Where they disagree, Toast's price wins.

Table ordering wants a QR code on each table that opens the app with the
table number filled in (`#/order?table=12`); V1 asks the guest to type it.

## Push notifications and discount codes

- **Delivery.** Add Capacitor's Push Notifications plugin; it registers
  with APNs on iOS and FCM on Android and hands back a device token.
- **Backend.** Three small tables (devices, messages, redemptions) and one
  "send" endpoint. Supabase would do it: a table each, an edge function
  that fans a message out to FCM/APNs, and auth for the staff console.
- **Staff console.** `app/admin.html` already composes the message and
  previews it. Swap `send()` in `notifications.js` for a call to the
  backend and put the page behind a staff login. Today it has none, so
  don't publish it as it is.
- **Codes.** A code must exist in Toast to be honoured at the till or at
  checkout. Either create the discount in Toast and send its code, or
  (integrated route) have the backend apply the discount when it submits
  the order. One-per-guest limits need the redemptions table.
- Web push also works for guests who install the PWA; on iPhone only after
  "Add to Home Screen". `sw.js` already handles the `push` event.

## The two stores

`capacitor.config.json` points Capacitor at `app/`. With Node installed:

```bash
npm install
npx cap add ios && npx cap add android
npx cap sync
```

This has not been run; the machine this was built on has no Node. Before
building, add `<meta name="mag-content" content="https://<host>/">` to
`app/index.html` so the bundled app reads content and pictures from the
hosted copy (see `content.js`).

Store review notes:

- Apple rejects apps that are only a website in a wrapper. Native push and
  in-app ordering are the usual answer, so submit after those work, not
  with the mocks.
- The app shows alcohol. Expect a 17+ rating on Apple and the matching
  content rating on Google.
- Both stores want a privacy policy URL, screenshots and a support
  contact.

## Keeping the scrape running

Run `python3 scraper/scrape_wix.py` hourly wherever the site is published
from (cron, launchd or a scheduled CI job), then publish `app/`. Exit code 2
means the page shape changed and nothing was written; that should alert
someone. `meta.json` records `lastMenuChanges`, which could later feed a
"new on the menu" notification.

Wix also has official APIs (Events, Restaurants Menus). With the
collaborator invite those would be sturdier than reading HTML, but the menu
on this site is typed into ordinary text boxes, not the Wix Menus app, so
only events would benefit today.

## Smaller things left out of V1

- Modifiers ("add fries for $2", sauce choice) are free-text requests.
- Drinks can't be ordered: the website lists no drink prices.
- Event reminders are remembered but never fire.
- No accounts, order history across devices, or loyalty.
- No dark theme; the site has none.
