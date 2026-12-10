import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// En desarrollo, /api va al BFF local (apps/bff, puerto 3000). En producción el front y el BFF comparten dominio.
export default defineConfig({
    plugins: [react()],
    server: {
        proxy: { "/api": "http://localhost:3000" },
    },
});
