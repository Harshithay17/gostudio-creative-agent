import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GoStudio Creative Agent",
  description:
    "Describe what you want. An AI creative agent (fal Agent SDK) creates and edits images and videos in a chat.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
