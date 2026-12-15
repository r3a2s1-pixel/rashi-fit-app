import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "RashFit",
    short_name: "RashFit",
    description: "Personal warmups, stretches, recovery and running intervals.",
    display: "standalone",
    start_url: "/",
    scope: "/",
    background_color: "#081321",
    theme_color: "#081321",
    icons: [
      { src: "/mark-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
