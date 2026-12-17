export const SITE_URL = (
  import.meta.env.VITE_SITE_URL || "https://hosteldesk.in"
).replace(/\/+$/, "");

export interface SeoConfig {
  title: string;
  description: string;
  path?: string;
  noIndex?: boolean;
  ogType?: "website" | "article";
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>;
}

export function buildSeoHead({
  title,
  description,
  path = "/",
  noIndex = false,
  ogType = "website",
  jsonLd,
}: SeoConfig) {
  const cleanPath = path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}`;
  const canonicalUrl = `${SITE_URL}${cleanPath}`;
  const ogImage = `${SITE_URL}/logo.png`;
  const robots = noIndex ? "noindex,nofollow" : "index,follow";

  const scripts = jsonLd
    ? [
        {
          type: "application/ld+json",
          children: JSON.stringify(
            Array.isArray(jsonLd)
              ? { "@context": "https://schema.org", "@graph": jsonLd }
              : jsonLd
          ),
        },
      ]
    : [];

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { name: "robots", content: robots },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: ogType },
      { property: "og:site_name", content: "HostelDesk" },
      { property: "og:image", content: ogImage },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: ogImage },
    ],
    links: [{ rel: "canonical", href: canonicalUrl }],
    scripts,
  };
}
