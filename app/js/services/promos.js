// Discount codes. In V1 the list ships in data/promos.json and the maths
// runs on the phone. In phase 2 the code is checked by the backend against
// Toast, since a discount the till does not know about cannot be honoured.
export function findPromo(promos, code) {
  const wanted = String(code || "").trim().toUpperCase();
  return (promos || []).find((p) => p.code && p.code.toUpperCase() === wanted) || null;
}

export function applyPromo(promos, code, subtotal, now = new Date()) {
  if (!code) return { ok: false, discount: 0 };
  const promo = findPromo(promos, code);
  if (!promo) return { ok: false, discount: 0, reason: "We don't recognise that code." };
  if (promo.expires && new Date(promo.expires) < now) {
    return { ok: false, discount: 0, reason: "That code has expired." };
  }
  if (promo.minSubtotal && subtotal < promo.minSubtotal) {
    return { ok: false, discount: 0, promo,
      reason: `Add $${(promo.minSubtotal - subtotal).toFixed(2)} more to use ${promo.code}.` };
  }
  const raw = promo.kind === "percent" ? subtotal * promo.value / 100 : promo.value;
  const discount = Math.min(subtotal, Math.round(raw * 100) / 100);
  return { ok: true, discount, promo };
}
