import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/about",
        "/features",
        "/how-it-works",
        "/algorithms",
        "/experiments",
        "/demo",
        "/contact",
        "/privacy",
        "/terms",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
