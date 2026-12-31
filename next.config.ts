import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The fal client is only imported from server route handlers.
  serverExternalPackages: ["@fal-ai/client"],
};

export default nextConfig;
