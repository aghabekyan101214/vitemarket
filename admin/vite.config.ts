import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  // Same-origin API in dev/preview: no CORS setup needed locally.
  const proxy = {
    "/admin/v1": { target: env.ADMIN_API_PROXY_TARGET || "http://localhost:8000", changeOrigin: true },
  };
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    server: { port: 5173, proxy },
    preview: { port: 4173, proxy },
    test: { environment: "node", include: ["src/**/*.test.ts"] },
  };
});
