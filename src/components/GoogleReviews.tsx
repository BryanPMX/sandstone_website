import { getGooglePlacesApiKey, getGooglePlaceId } from "@/config";
import { GoogleReviewsCarousel } from "./GoogleReviewsCarousel";

type GoogleReview = {
  author_name: string;
  author_url: string;
  profile_photo_url: string;
  rating: number;
  relative_time_description: string;
  text: string;
  time: number;
};

type GooglePlacesResponse = {
  result?: {
    reviews?: GoogleReview[];
    rating?: number;
    user_ratings_total?: number;
  };
  status: string;
  error_message?: string;
};

async function fetchGoogleReviews(): Promise<GoogleReview[]> {
  const apiKey = getGooglePlacesApiKey();
  const placeId = getGooglePlaceId();

  if (!apiKey || !placeId) {
    return [];
  }

  const params = new URLSearchParams({
    place_id: placeId,
    fields: "name,rating,reviews,user_ratings_total",
    reviews_sort: "newest",
    key: apiKey,
  });

  const url = `https://maps.googleapis.com/maps/api/place/details/json?${params.toString()}`;

  try {
    const response = await fetch(url, {
      next: {
        revalidate: 3600,
      },
    });

    if (!response.ok) {
      console.error(
        "Failed to fetch Google reviews:",
        response.status,
        response.statusText
      );

      return [];
    }

    const data = (await response.json()) as GooglePlacesResponse;

    if (data.status !== "OK") {
      console.error(
        "Google Places API error:",
        data.status,
        "Reviews are temporarily unavailable"
      );

      return [];
    }

    const reviews = data.result?.reviews ?? [];

    if (reviews.length === 0) {
      return [];
    }

    return [...reviews].sort((a, b) => b.time - a.time);
  } catch {
    console.error("Error fetching Google reviews");

    return [];
  }
}

export async function GoogleReviews() {
  const reviews = await fetchGoogleReviews();

  return (
    <section className="border-t border-[var(--sandstone-charcoal)]/10 bg-white py-16 md:py-24">
      <div className="mx-auto w-full max-w-7xl px-4 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--sandstone-navy)] sm:text-sm">
            {reviews.length > 0 ? "Client Testimonials" : "Google Reviews"}
          </p>

          <h2 className="mt-3 font-heading text-3xl font-bold text-[var(--sandstone-navy)] sm:text-4xl">
            {reviews.length > 0
              ? "See what families are saying about Sandstone"
              : "Find Sandstone on Google"}
          </h2>

          <p className="mt-4 text-[15px] leading-relaxed text-[var(--sandstone-charcoal)]/80 sm:text-base">
            {reviews.length > 0
              ? "Read the stories of clients who have bought and sold with us."
              : "Visit Google to read or share your experience with Sandstone."}
          </p>
        </div>

        {reviews.length > 0 && <GoogleReviewsCarousel reviews={reviews} />}

        <div className="mt-8 flex justify-center">
          <a
            href="https://www.google.com/search?q=Sandstone+Real+Estate+Team+by+Alejandro+Gamboa+Reviews"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-full bg-[var(--sandstone-navy)] px-8 py-3.5 text-[13px] font-bold uppercase tracking-[0.14em] text-white transition-opacity duration-300 hover:opacity-90"
          >
            Find Sandstone on Google
          </a>
        </div>
      </div>
    </section>
  );
}