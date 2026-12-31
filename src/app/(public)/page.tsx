import Link from "next/link";
import { SITE_ORIGIN } from "@/constants/seo";

import { FeaturedListingsSection } from "@/components/sections/FeaturedListingsSection";
import { BlogTeaserSection } from "@/components/sections/BlogTeaserSection";
import { PrimaryActionTiles } from "@/components/sections/PrimaryActionTiles";
import { ContactForm } from "@/components/ContactForm";
import { GoogleReviews } from "@/components/GoogleReviews";
import { SiteFooter } from "@/components/SiteFooter";
import ExploreNearbyAreas from "@/components/ExploreNearbyAreas";
import { FinancingBanner } from "@/components/FinancingBanner";
import {
  VeteransDayHomeHeader,
  VeteransDayHomeHero,
} from "@/components/VeteransDaySchedule";

import { fetchMyPropertyCards, getSortedPosts } from "@/services";
import { isAlejandroListing } from "@/lib";
import { HOME_FAQ_SCHEMA_EN, HOME_FAQ_SCHEMA_ES } from "@/constants/site";

export const revalidate = 600;

const SHOW_LUXURY_BANNER = false;

export const metadata = {
  alternates: { canonical: `${SITE_ORIGIN}/` },
  title: "Sandstone Real Estate Group | Luxury Homes in El Paso, TX",
  description:
    "Explore luxury homes, military relocation services, and real estate opportunities in El Paso, Texas with Sandstone Real Estate Group. Buy, sell, and rent homes near Fort Bliss and across the Southwest.",
};

export default async function Home() {
  const [properties, posts] = await Promise.all([
    fetchMyPropertyCards(),
    getSortedPosts(),
  ]);

  const latestPosts = posts.slice(0, 3);

  const alejandroSparkProperties = properties
    .filter(
      (property) =>
        Boolean(property.sparkSource) && isAlejandroListing(property),
    )
    .slice(0, 12);

  return (
    <>
      <script
        id="local-business-structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": ["RealEstateAgent", "LocalBusiness"],
            name: "Sandstone Real Estate Group",
            url: `${SITE_ORIGIN}/`,
            description:
              "Luxury real estate and military PCS specialist serving El Paso, Fort Bliss, Horizon City, Upper Valley, Canutillo, and Santa Teresa.",
            telephone: "+19152776707",
            address: {
              "@type": "PostalAddress",
              addressLocality: "El Paso",
              addressRegion: "TX",
              addressCountry: "US",
            },
            geo: {
              "@type": "GeoCoordinates",
              latitude: 31.7619,
              longitude: -106.485,
            },
            areaServed: [
              "El Paso, TX",
              "Fort Bliss, TX",
              "Horizon City, TX",
              "Upper Valley, TX",
              "Canutillo, TX",
              "Santa Teresa, NM",
            ],
            serviceType: [
              "Real Estate Sales",
              "Military PCS",
              "VA Home Buying",
              "Luxury Homes",
              "Home Selling",
            ],
          }).replace(/</g, "\\u003c"),
        }}
      />

      <script
        id="home-faq-schema-es"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_FAQ_SCHEMA_ES).replace(/</g, "\\u003c"),
        }}
      />

      <script
        id="home-faq-schema-en"
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(HOME_FAQ_SCHEMA_EN).replace(/</g, "\\u003c"),
        }}
      />

      <VeteransDayHomeHeader />

      <main className="min-h-screen overflow-x-hidden">
        <VeteransDayHomeHero />

        <section className="w-full overflow-hidden">
          <Link
            href="/pcs"
            className="block w-full"
            aria-label="Learn more about military PCS services"
          >
            <picture>
              <source
                media="(max-width: 768px)"
                srcSet="/uploads/new_usa_banner-mobile@1x.webp 375w, /uploads/new_usa_banner-mobile@2x.webp 750w"
                sizes="100vw"
              />
              <img
                src="/uploads/new_usa_banner.png"
                width={2172}
                height={213}
                loading="lazy"
                alt="Military PCS Specialist — start your move"
                className="block h-auto w-full"
              />
            </picture>
          </Link>
        </section>

        {SHOW_LUXURY_BANNER && (
          <section className="w-full overflow-hidden bg-[#071a33]">
            <Link
              href="/luxury-homes"
              className="block w-full"
              aria-label="Explore luxury homes with Sandstone Real Estate Team"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- Preserve existing image delivery; optimization is intentionally disabled. */}
              <img
                src="/uploads/luxury_banner.png"
                alt="Luxury Homes — exclusive properties and exceptional lifestyles"
                className="block h-auto w-full"
              />
            </Link>
          </section>
        )}

        <FeaturedListingsSection properties={alejandroSparkProperties} />

        <GoogleReviews />

        <ContactForm />

        <FinancingBanner />

        <ExploreNearbyAreas compact />

        <BlogTeaserSection posts={latestPosts} />

        <PrimaryActionTiles />
      </main>

      <SiteFooter />
    </>
  );
}
