import type { Metadata, Viewport } from "next";
import { Archivo, Martian_Mono, Newsreader } from "next/font/google";
import { Providers } from "@/components/providers";
import "./globals.css";

// One family, many voices: Archivo's width axis runs from signage-condensed headlines to the UI text.
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin"], axes: ["wdth"] });
// Data plates: counts, dates, domains, statuses.
const martian = Martian_Mono({ variable: "--font-martian", subsets: ["latin"] });
// Long-form reading only (summaries, the reader view); the browser fetches it only where it is used.
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: { default: "Cairn", template: "%s · Cairn" },
  description: "Save anything. Understand everything. Find it instantly.",
  applicationName: "Cairn",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0eee7" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0d0b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning
      className={`${archivo.variable} ${martian.variable} ${newsreader.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
