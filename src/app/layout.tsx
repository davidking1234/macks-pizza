import type { Metadata } from "next";
import { IM_Fell_DW_Pica, Merriweather } from "next/font/google";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import "./globals.css";

const heading = Merriweather({
  variable: "--font-merriweather",
  subsets: ["latin"],
  weight: ["400", "700"],
});

const body = IM_Fell_DW_Pica({
  variable: "--font-fell",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${heading.variable} ${body.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <SiteHeader />
        <main className="flex-1">{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
