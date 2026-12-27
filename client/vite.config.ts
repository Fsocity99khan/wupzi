import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwind()],
  // The prerender step runs in Node, which cannot import the font package's CSS by itself.
  ssr: { noExternal: ["@fontsource-variable/inter"] },
  server: { proxy: { "/api": "http://localhost:4000" } },
});
