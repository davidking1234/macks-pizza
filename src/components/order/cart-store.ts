"use client";

/**
 * The cart, kept in the browser's own storage so it is still there after a
 * refresh or a visit to another page. Each way of ordering has its own cart.
 */

import { useCallback, useSyncExternalStore } from "react";
import { readCart, writeCart, type CartLine } from "@/lib/cart";
import type { OrderingMode } from "@/lib/order-check";

export type CartName = "pickup" | "dineIn" | "walkIn";

const storageKey = (name: CartName) => `macks-cart-${name}`;
const modeOf = (name: CartName): OrderingMode => (name === "pickup" ? "pickup" : "inPerson");

const listeners = new Set<() => void>();
/** What was last read or written, so the same list is handed back until it changes. */
const known = new Map<CartName, { saved: string | null; lines: CartLine[] }>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(name: CartName): CartLine[] {
  const last = known.get(name);
  let saved: string | null;
  try {
    saved = window.localStorage.getItem(storageKey(name));
  } catch {
    // Storage is blocked (some private windows): the cart lasts until the page closes.
    saved = last?.saved ?? null;
  }
  if (last && last.saved === saved) return last.lines;
  const lines = readCart(saved, modeOf(name));
  known.set(name, { saved, lines });
  return lines;
}

export function saveCart(name: CartName, lines: CartLine[]): void {
  const saved = writeCart(lines);
  known.set(name, { saved, lines });
  try {
    window.localStorage.setItem(storageKey(name), saved);
  } catch {
    // See above.
  }
  for (const listener of listeners) listener();
}

/**
 * The cart and a way to change it. The lines are `null` until the page has
 * loaded in the browser, because the server cannot see the cart.
 */
export function useCart(name: CartName): { lines: CartLine[] | null; setLines: (lines: CartLine[]) => void } {
  const lines = useSyncExternalStore(
    subscribe,
    () => read(name),
    () => null,
  );
  const setLines = useCallback((next: CartLine[]) => saveCart(name, next), [name]);
  return { lines, setLines };
}
