// MOCK push notifications.
//
// Messages come from two places in V1: data/promos.json (shipped with the
// content) and the staff console (admin.html), which "sends" to any open
// copy of the app on the same device through a BroadcastChannel. That is
// enough to demonstrate the whole flow: compose, receive, open, redeem.
//
// Phase 2: register the device with APNs/FCM through Capacitor's
// PushNotifications plugin, store the token on the backend, and have the
// staff console call the backend instead of the channel. `present()` and
// the inbox stay as they are. See docs/PHASE2.md.
const RECEIVED = "mag.push.received";
const CHANNEL = "mag-push";

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
};

export function received() { return read(RECEIVED, []); }

export function inbox(promos) {
  const all = [...received(), ...(promos || [])];
  const seen = new Set();
  return all.filter((m) => !seen.has(m.id) && seen.add(m.id))
    .sort((a, b) => String(b.sentAt).localeCompare(String(a.sentAt)));
}

export function send(message) {  // used by the staff console
  const stamped = { ...message, id: message.id || "local-" + Date.now(), sentAt: new Date().toISOString() };
  write(RECEIVED, [stamped, ...received()].slice(0, 30));
  try { new BroadcastChannel(CHANNEL).postMessage(stamped); } catch { /* unsupported */ }
  return stamped;
}

export function listen(onMessage) {
  try {
    const channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event) => onMessage(event.data);
  } catch { /* unsupported */ }
}

export async function askPermission() {
  if (!("Notification" in window)) return "unsupported";
  if (Notification.permission !== "default") return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return "denied"; }
}

// A system notification when the browser allows one; the caller always
// shows the in-app banner as well.
export async function systemNotify(message) {
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const options = { body: message.body, icon: "assets/icons/icon-192.png", tag: message.id,
      data: { url: "#/deals" } };
    if (reg) await reg.showNotification(message.title, options);
    else new Notification(message.title, options);
    return true;
  } catch { return false; }
}
