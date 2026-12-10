import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

// The typefaces are files in this repository (`src/app/fonts/`, both under the
// SIL Open Font License): Merriweather for headings and Source Serif 4 for
// everything else, so building the site needs nothing from the internet.
const heading = localFont({
  variable: "--font-merriweather",
  src: [
    { path: "./fonts/merriweather-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/merriweather-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  adjustFontFallback: "Times New Roman",
});

const body = localFont({
  variable: "--font-body",
  src: [
    { path: "./fonts/source-serif-4-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/source-serif-4-latin-400-italic.woff2", weight: "400", style: "italic" },
    { path: "./fonts/source-serif-4-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: {
    default: "Mack's Pizza of Stone Harbor",
    template: "%s | Mack's Pizza of Stone Harbor",
  },
  description:
    "Hand-tossed boardwalk pizza at 83rd and 3rd in Stone Harbor, NJ. A Mack family tradition since 1953.",
  icons: { icon: "/brand/favicon.svg" },
};

/** The public pages add the site header and footer in `(site)/layout.tsx`; the staff screens have their own in `staff/layout.tsx`. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${heading.variable} ${body.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
