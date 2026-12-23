import type { MetadataRoute } from "next";
import { THEME_COLORS } from "@/lib/theme/boot-script";
import { defaultToolCount } from "@/lib/tools/catalog";

/**
 * Web app manifest: lets people install the toolkit on a phone or desktop
 * and open it in its own window. Served at /manifest.webmanifest (exempt
 * from middleware); the icons are top-level files for the same reason.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Agile Toolkit",
    short_name: "Agile Toolkit",
    description: `${defaultToolCount()} free tools for agile teams: retros, planning poker, estimation, metrics and more. Your work is saved in your browser.`,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: THEME_COLORS.light,
    theme_color: THEME_COLORS.light,
    categories: ["productivity", "business"],
    // Installed, the toolkit is in the phone's share menu: a photo, a link
    // or some words from another app go to the open Canvas board, once a tap
    // there says so. The service worker takes the post (public/sw.js).
    share_target: {
      action: "/canvas?shared=1",
      method: "POST",
      enctype: "multipart/form-data",
      params: {
        title: "title",
        text: "text",
        url: "url",
        files: [{ name: "photos", accept: ["image/*"] }],
      },
      // Next's type has `params` as a list; the spec, and Chrome, an object.
    } as unknown as MetadataRoute.Manifest["share_target"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
