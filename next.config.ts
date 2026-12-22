import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () => [{ source: "/journeys", destination: "/tours/journeys", permanent: false }],
};

export default nextConfig;
