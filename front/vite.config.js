import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The API runs on port 4000. Going through this proxy keeps the login cookie on the same site.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": "http://localhost:4000" } },
});
