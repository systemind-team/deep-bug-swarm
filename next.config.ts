import type { NextConfig } from "next";

/**
 * Deep Bug Swarm is a page, a thin proxy (`app/api/swarm`) and one question to git (`app/api/github/public`).
 * Every review runs on SharedNet's swarm API; this site keeps nothing on a server of its own.
 */
const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default config;
