import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Register the React plugin so Vite can compile JSX and enable React refresh.
export default defineConfig({ plugins: [react()] });
