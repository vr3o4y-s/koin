import type { Metadata } from "next";
import { Press_Start_2P, Rubik } from "next/font/google";
import { PixelBurst } from "@/components/pixel-burst";
import { PondLife } from "@/components/pond-life";
import "./globals.css";

// A clean, friendly font for text and numbers; the classic arcade pixel font for titles
const body = Rubik({
  variable: "--font-body",
  subsets: ["latin"],
});

const title = Press_Start_2P({
  variable: "--font-title",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Koin", template: "%s · Koin" },
  description: "Track spending, split bills and manage subscriptions in USD and riel.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${body.variable} ${title.variable} h-full`}>
      <body className="min-h-full flex flex-col font-sans">
        <PondLife />
        <div aria-hidden className="pond-pads" />
        <PixelBurst />
        {children}
      </body>
    </html>
  );
}
