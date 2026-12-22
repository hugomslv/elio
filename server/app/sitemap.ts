import type { MetadataRoute } from "next";
import { INDEXED_PAGES, siteUrl } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return INDEXED_PAGES.map((path) => ({ url: `${siteUrl()}${path}` }));
}
