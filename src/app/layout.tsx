import type { Metadata, Viewport } from "next";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

export const metadata: Metadata = {
  title: "ULTRON — Personal Voice AI",
  description:
    "Futuristic personal voice AI assistant with Gemini 2.5 Flash, ElevenLabs streaming voice, memory vault, Google Calendar, YouTube Studio, Meeting Mode, and Morning Brief.",
  applicationName: "ULTRON",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ULTRON",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#030407",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="ultron-grid-bg min-h-full bg-[#030407] text-[#f2f5fa] font-sans flex flex-col selection:bg-[#ff3046]/40 selection:text-white">
        <PwaRegister />
        {children}
      </body>
    </html>
  );
}
