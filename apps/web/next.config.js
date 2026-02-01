const path = require("path");

/** @type {import("next").NextConfig} */
module.exports = {
  turbopack: {
    root: path.resolve(__dirname, "../../"),
  },

  typedRoutes: false, // 🔒 HARD DISABLE

  eslint: {
    ignoreDuringBuilds: true,
  },

  typescript: {
    ignoreBuildErrors: false,
  },
};
