import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  // 배포 환경의 nginx처럼 /api만 백엔드로 넘긴다
  server: { port: 5173, proxy: { "/api": "http://127.0.0.1:8000" } },
});
