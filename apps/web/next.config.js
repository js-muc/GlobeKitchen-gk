const path = require("path");

/** @type {import("next").NextConfig} */
module.exports = {
  turbopack: {
    root: path.resolve(__dirname, "../../"),
  },

  // ✅ FIX: allow POS machine in dev mode
  allowedDevOrigins: [
    "http://192.168.0.103:3000",
    "http://localhost:3000",
  ],

  typedRoutes: false,

  eslint: {
    ignoreDuringBuilds: true,
  },

  typescript: {
    ignoreBuildErrors: false,
  },
};
