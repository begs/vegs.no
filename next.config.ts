import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      // Serve the game at the root of its own subdomain.
      beforeFiles: [
        {
          source: "/",
          has: [{ type: "host", value: "ochiru.vegs.no" }],
          destination: "/ochiru",
        },
      ],
    };
  },
  async redirects() {
    return [
      {
        source: "/linni",
        destination: "https://www.youtube.com/watch?v=jtMHsNhQBvI",
        permanent: true,
      },
      {
        source: "/pkmn",
        destination: "https://gist.github.com/begs/91117b6d6eaf14eedd994bfa2b55af86",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
