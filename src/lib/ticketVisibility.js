import { isSalesClosed, salesClosedThrough } from "./salesCutoff";

// Tickets are hidden from the shop once sales for their draw have closed
// (14:30 Bangkok time on the draw date). Tickets with no draw, or a draw we
// don't know about, stay visible.
export function visibleOnly(tickets, draws, closedThrough = salesClosedThrough()) {
  const byId = {};
  draws.forEach((d) => (byId[d.id] = d));
  return tickets.filter((tk) => !isSalesClosed(byId[tk.draw_id]?.draw_date, closedThrough));
}
