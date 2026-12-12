"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { navLinks } from "@/data/site";

/** Keep the order and call buttons in reach even on the smallest phone. */
export default function SiteNav({ accounts }: { accounts: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: Event) => {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false;
      }
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, []);
  const links = accounts ? [...navLinks, { href: "/account", label: "My Account" }] : navLinks;
  const list = (
    <ul className="grid lg:flex lg:flex-wrap lg:justify-center lg:gap-x-5">
      {links.map(link => (
        <li key={link.href}>
          <Link href={link.href} className="flex min-h-11 items-center rounded-md px-3 underline-offset-4 hover:bg-white/10 focus-visible:bg-white/10 lg:px-0 lg:hover:bg-transparent lg:hover:underline"
            onClick={() => { if (menu.current) menu.current.open = false; }}>
            {link.label}
          </Link>
        </li>
      ))}
    </ul>
  );
  return (
    <nav aria-label="Main" className="order-last lg:order-none" onKeyDown={event => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }}>
      <div className="hidden lg:block">{list}</div>
      <details className="group lg:hidden" ref={menu}>
        <summary aria-label="Site navigation" className="flex size-11 cursor-pointer list-none items-center justify-center rounded-md group-open:bg-white/10 hover:bg-white/10 [&::-webkit-details-marker]:hidden">
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M2 5h20M2 12h20M2 19h20" className="group-open:hidden" />
            <path d="M4 4l16 16M4 20L20 4" className="hidden group-open:block" />
          </svg>
        </summary>
        <div className="absolute top-full right-2 z-30 max-h-[75dvh] w-56 overflow-auto rounded-b-lg border-t border-white/20 bg-charcoal p-2 shadow-lg">
          {list}
        </div>
      </details>
    </nav>
  );
}
