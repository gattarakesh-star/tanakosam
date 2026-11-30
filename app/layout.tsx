import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Tanakosam - Download Videos from YouTube, Instagram & X",
  description: "Paste a link, preview the media, choose quality, and download. Supports YouTube, Instagram, and X/Twitter.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
