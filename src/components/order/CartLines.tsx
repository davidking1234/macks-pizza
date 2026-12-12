"use client";

/** The lines of the cart, each with its price and ways to change or remove it. */

import { cartPies, checkItem, detailsLine, removeLine, setLineQuantity, type CartLine } from "@/lib/cart";
import { itemTitle } from "@/lib/describe";
import { hasGlutenFree, type OrderingMode } from "@/lib/order-check";
import { priceItem } from "@/lib/pricing";
import { site } from "@/data/site";
import GlutenFreeNotice from "./GlutenFreeNotice";
import { Button, Money, Notice, Stepper } from "./ui";

interface Props {
  lines: CartLine[];
  mode: OrderingMode;
  soldOut: string[];
  /** The most pies an online order can have, or null when there is no limit. */
  maxPies: number | null;
  onChange: (lines: CartLine[]) => void;
  /** Opens a pie or slice to change it. */
  onEdit: (line: CartLine) => void;
}

/** The first problem with any line, so the checkout can wait until it is fixed. */
export function cartProblem(lines: CartLine[], mode: OrderingMode, soldOut: string[], maxPies: number | null): string | undefined {
  for (const line of lines) {
    const { problem } = checkItem(line.item, mode, soldOut);
    if (problem) return problem;
  }
  if (maxPies !== null && cartPies(lines) > maxPies) {
    return `Online orders can have up to ${maxPies} pies. For a bigger order please call us at ${site.phone.display}.`;
  }
  return undefined;
}

export default function CartLines({ lines, mode, soldOut, maxPies, onChange, onEdit }: Props) {
  const pies = cartPies(lines);
  const atLimit = maxPies !== null && pies >= maxPies;

  return (
    <div>
      <ul className="divide-y divide-navy/10">
        {lines.map((line) => {
          const { item } = line;
          const title = itemTitle(item);
          const details = detailsLine(item);
          const { problem } = checkItem(item, mode, soldOut);
          const room = item.type === "pie" && maxPies !== null ? Math.max(maxPies - (pies - item.quantity), 1) : 20;
          return (
            <li key={line.id} className="py-3 first:pt-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-bold leading-tight">{title}</p>
                <Money cents={priceItem(item).amount} className="font-bold" />
              </div>
              {details && <p className="mt-1 text-base leading-snug text-charcoal/80 [overflow-wrap:anywhere]">{details}</p>}
              {problem && <p className="mt-1 text-base text-danger">{problem}</p>}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <Stepper value={item.quantity} max={Math.min(room, 20)} onChange={(quantity) => onChange(setLineQuantity(lines, line.id, quantity))} label={title} />
                <div className="flex gap-1">
                  {item.type !== "simple" && (
                    <Button look="quiet" className="min-h-11 px-3 text-base" onClick={() => onEdit(line)} aria-label={`Change ${title}`}>
                      Change
                    </Button>
                  )}
                  <Button look="quiet" className="min-h-11 px-3 text-base" onClick={() => onChange(removeLine(lines, line.id))} aria-label={`Remove ${title}`}>
                    Remove
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {atLimit && (
        <Notice className="mt-2">
          {pies > maxPies! ? `Online orders can have up to ${maxPies} pies.` : `That is ${maxPies} pies, the most we take in one online order.`} For a bigger
          order please call{" "}
          <a href={site.phone.href} className="whitespace-nowrap underline">
            {site.phone.display}
          </a>
          .
        </Notice>
      )}
      {hasGlutenFree(lines.map((line) => line.item)) && <GlutenFreeNotice className="mt-3" />}
    </div>
  );
}
