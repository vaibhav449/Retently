import type { Metadata } from "next";
import "./globals.css";
import { IBM_Plex_Sans } from "next/font/google";
import { themeBootstrap } from "@/lib/theme";
import { cn } from "@/lib/utils";

// The one typeface. I, l and 1 differ in it, which matters in questions about code and formulas.
const plex = IBM_Plex_Sans({ subsets: ["latin"], variable: "--font-plex" });

export const metadata: Metadata = {
  title: "Retently",
  description:
    "Retently remembers what you're about to forget, and catches what you're sure of but have wrong.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn("h-full font-sans antialiased", plex.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
