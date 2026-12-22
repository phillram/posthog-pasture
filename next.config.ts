import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () =>
    ["journeys", "experiments"].map((id) => ({ source: `/${id}`, destination: `/tours/${id}`, permanent: false })),
};

export default nextConfig;
