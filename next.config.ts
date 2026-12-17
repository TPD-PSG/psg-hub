import type { NextConfig } from "next";

const securityHeaders = [
  // SAMEORIGIN, not DENY (17 Dec 2026): newer Chrome PDF viewers blocked the Hub's own PDF previews.
  // Other sites still can't put the Hub in a frame.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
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
      // OpenStreetMap's map pictures (14 Dec 2026, Toby's choice): the Map page and the Nearby panels
      // on venues and tour stops. Pictures only: no outside scripts or data.
      "img-src 'self' data: blob: https://tile.openstreetmap.org",
      "font-src 'self'",
      "connect-src 'self'",
      // Quote preview shows the PDF the page itself just made (a blob: URL) in a frame
      "frame-src 'self' blob:",
      // …and the browser's PDF viewer counts as a plugin, so it needs this too, or the preview shows
      // "This content is blocked" (roadmap, 30 Nov). Still only our own pages and their own blobs.
      "object-src 'self' blob:",
      // 'self', not 'none' (17 Dec 2026): the preview frames inherit this, and Chrome's newer PDF viewer
      // then refused to show the quote (Rich, TWS quote preview). Only the Hub's own pages may frame it.
      "frame-ancestors 'self'",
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
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
