import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";

const config: NextConfig = {
  // Plain files only: the app has no server side.
  output: "export",
  trailingSlash: true,
  reactCompiler: true,
  // Keeps `next dev` from writing AGENTS.md into the repository.
  agentRules: false,
  experimental: { agentUpgrade: false, globalNotFound: true },
  turbopack: { root: fileURLToPath(new URL(".", import.meta.url)) },
};

export default config;
