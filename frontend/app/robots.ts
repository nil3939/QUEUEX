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
        "/os-concepts",
        "/demo",
        "/documentation",
        "/contact",
        "/privacy",
        "/terms",
      ],
      disallow: [
        "/dashboard",
        "/app",
        "/simulator",
        "/history",
        "/profile",
        "/settings",
        "/operator",
        "/admin",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
