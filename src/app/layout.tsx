import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CartVoice | Voice recovery",
  description: "A multilingual abandoned cart voice recovery demo.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
