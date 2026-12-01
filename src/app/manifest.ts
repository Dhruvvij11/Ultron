import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ULTRON — Personal AI Assistant",
    short_name: "ULTRON",
    description:
      "Voice-first personal AI assistant with Gemini brain, ElevenLabs voice, memory, Google Calendar, YouTube Studio, Meeting Mode, and Morning Brief.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#030407",
    theme_color: "#ff3046",
    categories: ["productivity", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-maskable.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
