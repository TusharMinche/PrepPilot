import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Let other devices on the same Wi-Fi use the dev server
  // (e.g. http://192.168.x.x:3000) and VS Code port forwarding
  // (*.devtunnels.ms). Dev-only; ignored in production.
  allowedDevOrigins: ["192.168.29.153", "192.168.*.*", "10.*.*.*", "*.local", "*.devtunnels.ms"],
};

export default nextConfig;
