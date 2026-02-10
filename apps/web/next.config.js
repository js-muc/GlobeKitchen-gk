const path = require("path");

/** @type {import("next").NextConfig} */
module.exports = {
  turbopack: {
    root: path.resolve(__dirname, "../../"),
  },

  // ✅ FIX: allow POS machine in dev mode
  allowedDevOrigins: [
    "http://localhost:3000",        // server local browser
    "http://192.168.0.103:3000",    // server via LAN
    "http://192.168.0.100:3000",    // POS terminal (REQUIRED)
  ],


  typedRoutes: false,

  eslint: {
    ignoreDuringBuilds: true,
  },

  typescript: {
    ignoreBuildErrors: false,
  },
};
