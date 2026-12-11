/**
 * Looking at and working the real screens, for the tour.
 *
 * Next keeps the staff screens the person has left in the page, hidden, so
 * every search here only counts what is on show.
 */

export function isShown(element: Element | null | undefined): element is HTMLElement {
  return element instanceof HTMLElement && element.isConnected && element.getClientRects().length > 0;
}

export function shownAll<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T[] {
  return [...root.querySelectorAll<T>(selector)].filter(isShown);
}

export function shown<T extends HTMLElement = HTMLElement>(selector: string, root: ParentNode = document): T | null {
  return shownAll<T>(selector, root)[0] ?? null;
}

export function count(selector: string, root: ParentNode = document): number {
  return shownAll(selector, root).length;
}

/** The first element on show whose text is exactly this. */
export function withText<T extends HTMLElement = HTMLElement>(selector: string, text: string, root: ParentNode = document): T | null {
  return shownAll<T>(selector, root).find((element) => element.textContent?.trim() === text) ?? null;
}

/** Types into a box the way a person would, so the screen notices. */
export function typeInto(element: HTMLInputElement | HTMLTextAreaElement | null, text: string): void {
  if (!element) return;
  const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(element, text);
  element.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Chooses from a drop-down list the way a person would. */
export function choose(element: HTMLSelectElement | null, value: string): void {
  if (!element) return;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

export function press(element: HTMLElement | null): void {
  element?.click();
}

/** Makes the board look again now instead of at its next three-second check. */
export function nudgeBoard(): void {
  document.dispatchEvent(new Event("visibilitychange"));
}
