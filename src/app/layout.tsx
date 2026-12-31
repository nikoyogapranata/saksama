import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "Saksama",
  description:
    "Membantu driver ojol memeriksa bukti sebelum memakai satu-satunya kesempatan banding.",
};

export const viewport: Viewport = { themeColor: "#23282b" };

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
