import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  // Base Next.js + TypeScript rules
  ...compat.extends("next/core-web-vitals", "next/typescript"),

  // Project-specific overrides
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "next-env.d.ts",
    ],

    rules: {
      // TEMP: don't fail build on `any` – we'll tighten types gradually
      "@typescript-eslint/no-explicit-any": "warn",

      // Make unused vars less painful; prefix with `_` when unused on purpose
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],

      // Allow existing `eslint-disable` comments without failing the build
      // (we'll clean them out as we refactor files)
      "eslint-comments/no-unused-disable": "off",
    },
  },
];

export default eslintConfig;
