import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// In development the server runs on 3200; /api and /db go there. In production the server serves
// the built app itself (WEB_DIR), so the same paths work without a proxy.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5273,
    strictPort: true,
    proxy: { "/api": "http://127.0.0.1:3200", "/db": "http://127.0.0.1:3200" },
  },
});
