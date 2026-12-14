/*
 * Message windowing for long chats. Only the tail of a conversation is
 * rendered at first; earlier pages are added when the reader scrolls up.
 */

export const INITIAL_VISIBLE_MESSAGES = 60;
export const EARLIER_PAGE_MESSAGES = 40;
export const EARLIER_TRIGGER_PX = 120;

export function initialWindowStart(count) {
  return Math.max(0, Math.max(0, Number(count) || 0) - INITIAL_VISIBLE_MESSAGES);
}

export function earlierWindowStart(start) {
  return Math.max(0, Math.max(0, Number(start) || 0) - EARLIER_PAGE_MESSAGES);
}

export function hiddenMessageCount(count, start) {
  return Math.max(0, Math.min(Math.max(0, Number(count) || 0), Math.max(0, Number(start) || 0)));
}

export function shouldLoadEarlier(scrollTop, start) {
  return Number(start) > 0 && Number(scrollTop) <= EARLIER_TRIGGER_PX;
}

export function windowMessages(messages, start) {
  const list = Array.isArray(messages) ? messages : [];
  const from = Math.min(Math.max(0, Number(start) || 0), list.length);
  return { start: from, items: list.slice(from) };
}
