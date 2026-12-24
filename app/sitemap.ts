import type { MetadataRoute } from "next";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/home", "/latest", "/about", "/connect", "/press-kit"].map(
    (path) => ({
      url: `https://www.martinezaccess.com${path}`,
      lastModified: path === "" ? "2026-12-24" : "2026-09-24",
      changeFrequency: path === "" || path === "/latest" ? "daily" : "monthly",
      priority: path === "" ? 1 : 0.7,
    }),
  );
}
