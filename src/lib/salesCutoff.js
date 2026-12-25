import { useEffect, useState } from "react";

// Ticket sales for a draw stop when the draw starts: 14:30 Bangkok time on the
// draw date. The database (block_expired_sale) and the Telegram bot use the
// same time, so if this ever changes, change it in all three places.
const CUTOFF_MINUTES = 14 * 60 + 30;
const BANGKOK_OFFSET_MINUTES = 7 * 60; // no daylight saving in Thailand
const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;

// Today's date in Bangkok (YYYY-MM-DD), whatever the device's time zone.
export function bangkokToday(now = Date.now()) {
  return new Date(now + BANGKOK_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 10);
}

// The latest draw date whose sales have closed: today once it is 14:30 in
// Bangkok, otherwise yesterday.
export function salesClosedThrough(now = Date.now()) {
  return new Date(now + (BANGKOK_OFFSET_MINUTES - CUTOFF_MINUTES) * MINUTE).toISOString().slice(0, 10);
}

// Tickets with no draw date never close.
export function isSalesClosed(drawDate, closedThrough = salesClosedThrough()) {
  return !!drawDate && drawDate <= closedThrough;
}

export function msUntilNextCutoff(now = Date.now()) {
  const shifted = now + (BANGKOK_OFFSET_MINUTES - CUTOFF_MINUTES) * MINUTE;
  return DAY - (shifted % DAY);
}

// Same value as salesClosedThrough(), but re-renders the page at the moment
// sales close, so an open page stops offering those tickets by itself. Phones
// pause timers while locked, so it is also checked when the page is shown again.
export function useSalesClosedThrough() {
  const [closedThrough, setClosedThrough] = useState(() => salesClosedThrough());

  useEffect(() => {
    let timer;
    function update() {
      clearTimeout(timer);
      setClosedThrough(salesClosedThrough());
      timer = setTimeout(update, msUntilNextCutoff() + 50);
    }
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pageshow", update);
    };
  }, []);

  return closedThrough;
}
