// Which prize tiers a 6-digit ticket number wins in a draw.
//
// Thai Government Lottery tiers are matched in three different ways:
//   - 6-digit numbers (First, Near first, 2nd-5th prize): whole number must match
//   - 3-digit "Front 3 digits": the ticket's FIRST 3 digits must match
//   - 3-digit "Last 3 digits" and 2-digit "Last 2 digits": the ticket's LAST digits must match
// A tier counts as "front" when its label says so (English "front" or Thai "หน้า").
//
// One ticket can win more than one tier (e.g. Last 3 AND Last 2), so this
// returns every matching tier, not just the first.
const FRONT_LABEL = /front|หน้า/i;

export function tierMatches(number, tier) {
  const ticket = String(number || "").trim();
  if (!/^\d{6}$/.test(ticket)) return false;
  const isFront = FRONT_LABEL.test(tier?.label || "");
  return (tier?.numbers || []).some((raw) => {
    const n = String(raw || "").trim();
    if (!n) return false;
    if (n.length === 6) return ticket === n;
    return isFront ? ticket.startsWith(n) : ticket.endsWith(n);
  });
}

export function matchTiers(number, draw) {
  return (draw?.tiers || []).filter((tier) => tierMatches(number, tier));
}

// Lottery prizes are always paid in Thai baht, whatever currency the store
// itself is set to in Admin > Settings, so prizes never use that setting.
export const PRIZE_CURRENCY = "THB";

// "2,000" -> "2,000 THB". Strips a THB / baht / ฿ the admin may already have
// typed, so it never shows twice.
export function formatPrize(prize) {
  const amount = String(prize ?? "").replace(/THB|บาท|baht|฿/gi, "").trim();
  return amount ? `${amount} ${PRIZE_CURRENCY}` : "";
}

// The text stored in tickets.win, e.g. "Last 2 digits · 2,000 THB".
// Several wins are joined with " + ".
export function winLabel(tiers) {
  return tiers.map((t) => `${t.label} · ${formatPrize(t.prize)}`).join(" + ");
}
