import type { NextConfig } from "next";

const securityHeaders = (imgExtra = "") => [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microphone for the Hub's own pages only: live transcription when recording a production meeting.
  // Camera for the Hub's own pages only: scanning rental kit barcodes on the warehouse floor.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=()" },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // 'unsafe-eval' only for the dev server's hot reload; the live site doesn't need it (live security check)
      `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      `img-src 'self' data: blob:${imgExtra}`,
      "font-src 'self'",
      "connect-src 'self'",
      // Quote preview shows the PDF the page itself just made (a blob: URL) in a frame
      "frame-src 'self' blob:",
      // …and the browser's PDF viewer counts as a plugin, so it needs this too, or the preview shows
      // "This content is blocked" (roadmap, 30 Nov). Still only our own pages and their own blobs.
      "object-src 'self' blob:",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false, // don't announce the framework (live security check, 27 Nov 2026)
  images: {
    unoptimized: true,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "200mb",
    },
    // Request bodies pass through proxy.ts; above this they'd be cut short (default 10 MB).
    // Matches the largest upload cap in proxy.ts.
    proxyClientMaxBodySize: "100mb",
  },
  // Type errors now fail the build instead of deploying broken code
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    return [
      {
        // Everywhere but the map page: pictures from the Hub only
        source: "/((?!map$).*)",
        headers: securityHeaders(),
      },
      {
        // The map page (14 Dec 2026, Toby's choice): it may also show OpenStreetMap's map pictures.
        // Only the pictures: no scripts or data from outside, and the rest of the Hub is unchanged.
        source: "/map",
        headers: securityHeaders(" https://tile.openstreetmap.org"),
      },
    ];
  },
};

export default nextConfig;
