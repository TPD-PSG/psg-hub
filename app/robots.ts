// The Hub is private: search engines are asked not to look at any of it (round 4 audit: robots.txt
// used to send them to the login page).
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
