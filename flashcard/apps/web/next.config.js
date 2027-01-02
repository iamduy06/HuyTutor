const cookieHost = (process.env.COOKIE_DOMAIN || "").replace(/^\./, "").trim();
const dynamicRemotePatterns = [];
if (cookieHost) {
  dynamicRemotePatterns.push({ protocol: "https", hostname: cookieHost });
  dynamicRemotePatterns.push({ protocol: "https", hostname: `*.${cookieHost}` });
}
if (process.env.R2_DOMAIN) {
  try {
    const r2Host = new URL(process.env.R2_DOMAIN).hostname;
    if (r2Host) {
      dynamicRemotePatterns.push({ protocol: "https", hostname: r2Host });
    }
  } catch {}
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    remotePatterns: [
      ...dynamicRemotePatterns,
      { protocol: "https", hostname: "*.workers.dev" },

      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
    ],
  },
  transpilePackages: ["@huytutor/shared"],
  experimental: {
    externalDir: true,
  },
  env: {
    SSO_URL: process.env.SSO_URL,
    APP_URL: process.env.APP_URL,
    SUPPORT_URL: process.env.SUPPORT_URL,
    SHOP_URL: process.env.SHOP_URL,
    COOKIE_DOMAIN: process.env.COOKIE_DOMAIN || "",
  },
  async rewrites() {
    const rawApiUrl = process.env.API_URL;
    if (!rawApiUrl) return [];
    const trimmed = rawApiUrl.replace(/\/+$/, "");
    const baseApi = trimmed.replace(/\/api(\/v1)?$/, "");
    return [
      {
        source: "/api/v1/:path*",
        destination: `${baseApi}/api/v1/:path*`,
      },
      {
        source: "/api/:path*",
        destination: `${baseApi}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
