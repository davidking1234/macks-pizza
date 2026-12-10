"use client";

/**
 * The Google map on the home page. Google's map is as heavy as the rest of
 * the page put together, so it is only fetched once the page itself has
 * finished loading. Until then its space is kept, so nothing moves.
 */

import { useEffect, useState } from "react";

export default function MapFrame({ src, title, className }: { src: string; title: string; className: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    let timer = 0;
    const start = () => {
      // A moment after everything else, so the page can answer taps first.
      timer = window.setTimeout(() => setShow(true), 300);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => {
      window.removeEventListener("load", start);
      window.clearTimeout(timer);
    };
  }, []);

  if (!show) return <div className={`${className} bg-sand`} role="img" aria-label={title} />;
  return <iframe src={src} title={title} className={className} />;
}
