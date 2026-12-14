// MOCK ordering. Nothing here reaches the kitchen.
//
// Phase 2 replaces this file's two functions with calls to our own small
// backend, which holds the Toast credentials and talks to Toast's Orders
// API (menu sync, price check, order submit, status webhooks). The shape of
// `order` below is what the checkout screen already produces, so the screens
// do not change. See docs/PHASE2.md.
export const ORDERING_MODE = "mock";

// Demo timings so the status screen can be watched end to end.
const STAGES = [
  { key: "received", label: "Order received", detail: "We have your order.", after: 0 },
  { key: "kitchen", label: "In the kitchen", detail: "The crew is on it.", after: 12 },
  { key: "ready", label: "Ready", detail: null, after: 40 },
];

export async function submitOrder(order) {
  await new Promise((done) => setTimeout(done, 900));
  const number = "MA-" + String(Math.floor(100 + Math.random() * 900));
  return { ...order, id: crypto.randomUUID?.() ?? String(Date.now()), number, placedAt: Date.now() };
}

export function orderStatus(order, now = Date.now()) {
  const seconds = (now - order.placedAt) / 1000;
  const current = STAGES.filter((s) => seconds >= s.after).length - 1;
  return STAGES.map((stage, i) => ({
    ...stage,
    detail: stage.detail ?? (order.type === "table"
      ? `On its way to table ${order.table}.` : "Pick it up at the bar."),
    state: i < current ? "done" : i === current ? (i === STAGES.length - 1 ? "done" : "now") : "todo",
  }));
}
