import type { Metadata } from "next";
import "./globals.css";
import { Bricolage_Grotesque, Geist } from "next/font/google";
import { themeBootstrap } from "@/lib/theme";
import { cn } from "@/lib/utils";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
const brand = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-brand" });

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
      className={cn("h-full font-sans antialiased", geist.variable, brand.variable)}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
