import { glutenFreeNotice } from "@/lib/order-check";

/** The owner's gluten free notice, kept small so it reads as one short line. */
export default function GlutenFreeNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`border-l-4 border-navy/40 pl-3 text-sm leading-snug text-charcoal/85 ${className}`}>
      <strong className="font-bold">Gluten free pies:</strong> {glutenFreeNotice}
    </p>
  );
}
