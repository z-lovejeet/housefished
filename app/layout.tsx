import "@fontsource-variable/national-park";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "HouseFished: how big is that room really?",
  description: "HouseFished estimates a room's real size from its listing photo and puts a real bed in it.",
};

export const viewport: Viewport = { themeColor: "#d3ddd0" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
