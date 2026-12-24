import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// https://vite.dev/config/
export default ({ mode }: { mode: string }) =>
  defineConfig({
    server: {
      // `wrangler dev` writes Durable Object state under .wrangler/ inside the
      // project root. Vite watching it turns every Room message into a full
      // reload, which reconnects the socket and writes again — a loop.
      watch: { ignored: ["**/.wrangler/**"] },
      proxy: {
        "/rooms": { target: "http://localhost:8787", ws: true },
      },
    },
    plugins: [
      react(),
      babel({ presets: [reactCompilerPreset()] }),
      tailwindcss(),
      VitePWA({
        injectRegister: "auto",
        registerType: "autoUpdate",
        includeAssets: ["Chun.svg", "Chun192.png", "Chun512.png", "**/*.svg"],
        devOptions: {
          enabled: mode === "development",
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2,webmanifest}"],
        },
        manifest: {
          name: "Tenbou",
          short_name: "Tenbou",
          start_url: "/",
          display: "standalone",
          background_color: "#eef1ec",
          lang: "en",
          scope: "/",
          description: "Riichi Mahjong Game Tracker",
          theme_color: "#eef1ec",
          icons: [
            { src: "tenbou192.png", sizes: "192x192", type: "image/png" },
            { src: "tenbou512.png", sizes: "512x512", type: "image/png" },
          ],
        },
      }),
    ],
  });
