import type { NextConfig } from "next";

const nextConfig: NextConfig = process.env.NEXT_PUBLIC_RASHFIT_IOS === "1" ? {
  output: "export",
  images: { unoptimized: true },
} : {
  allowedDevOrigins: ["192.168.2.85"],
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
    ];
  },
};

export default nextConfig;
