import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "República do Lucro",
    short_name: "República",
    description:
      "Jogo 2D casual de economia, política e trapaça para grupos de 2 a 5 amigos.",
    start_url: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: "#070b14",
    theme_color: "#070b14",
    lang: "pt-BR",
    categories: ["games", "entertainment"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
