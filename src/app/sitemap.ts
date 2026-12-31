import { SITE_ORIGIN } from "@/constants/seo";
import { MetadataRoute } from "next";
import { cache } from "react";
import { fetchMyPropertyCards, getSortedPosts } from "@/services";
import { BLOG_CATEGORIES } from "@/config/blog-areas";

const getCachedProperties = cache(async () => {
  return fetchMyPropertyCards();
});

const getCachedBlogPosts = cache(async () => {
  return getSortedPosts();
});

const areaPages = [
  "/areas",
  "/areas/canutillo-tx",
  "/areas/downtown-utep",
  "/areas/east-el-paso",
  "/areas/fort-bliss",
  "/areas/santa-teresa-nm",
  "/areas/horizon-city-tx",
  "/areas/upper-valley",
  "/areas/west-el-paso",
  "/areas/northeast-el-paso",
  "/areas/lower-valley",
  "/areas/sandstones-new-builds",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [properties, blogPosts] = await Promise.all([
    getCachedProperties(),
    getCachedBlogPosts(),
  ]);

  const baseUrl = SITE_ORIGIN;

  const areaUrls = areaPages.map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.85,
  }));

  const listingUrls = properties.map((property) => ({
    url: `${baseUrl}/listings/${encodeURIComponent(property.routeId)}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.8,
  }));

  const blogPostUrls = blogPosts.map((post) => ({
    url: `${baseUrl}/blog/${post.slug}`,
    lastModified: new Date(post.date),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const categoryUrls = BLOG_CATEGORIES.map((category) => ({
    url: `${baseUrl}/blog/category/${category.slug}`,
    lastModified: new Date(),
    changeFrequency: "weekly" as const,
    priority: 0.65,
  }));

  return [
    {
      url: baseUrl,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}/listings`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/listings/map`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/blog`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/pcs`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/va-loans`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/financing/apmortgage`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/sell`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/rent`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/join`,
      lastModified: new Date(),
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/privacy-policy`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${baseUrl}/terms-and-conditions`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 0.3,
    },
    ...[
      "/commercial-properties",
      "/bah-calculator",
      "/pcs-el-paso-checklist",
      "/pcs/va-loan-guide",
    ].map((path) => ({
      url: `${baseUrl}${path}`,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...areaUrls,
    ...categoryUrls,
    ...blogPostUrls,
    ...listingUrls,
  ];
}
