import next from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "out/**", "next-env.d.ts"] },
  ...next,
  ...nextTs,
  {
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
    },
  },
  {
    // The engine stays pure: no React, no app code, no browser globals.
    files: ["src/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: ["react", "react-*", "next", "next/*", "@/*", "@xyflow/*", "zustand"] }],
      "no-restricted-globals": ["error", "window", "document", "localStorage", "navigator"],
      "no-restricted-properties": [
        "error",
        { object: "Math", property: "random", message: "Use draw() with a seeded stream." },
        { object: "Date", property: "now", message: "Use the simulated clock." },
      ],
    },
  },
];

export default config;
