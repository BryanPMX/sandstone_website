"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { ChevronDown, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import salute from "./SaluteRefined.module.css";
import {
  LISTINGS_MAP_PATH,
  DEFAULT_PROPERTY_SEARCH_MARKET,
  DEFAULT_PROPERTY_SEARCH_PRESET_FILTERS,
  inferPropertySearchMarketFromInput,
  getPropertySearchMarketLabel,
  getPropertySearchPriceOptions,
  PROPERTY_SEARCH_BED_OPTIONS,
  PROPERTY_SEARCH_BATH_OPTIONS,
  buildListingsMapHref,
  type PropertySearchMarket,
  type PropertySearchPresetFilters,
} from "@/lib";

const SEARCH_PLACEHOLDER = "Enter an address, ZIP…";

interface PlaceSuggestion {
  description: string;
  placeId: string;
}

interface GooglePlacePrediction {
  description: string;
  place_id: string;
}

interface GooglePlaceDetailsResult {
  geometry?: {
    location?: {
      lat: () => number;
      lng: () => number;
    };
  };
}

interface GooglePlacesAutocompleteService {
  getPlacePredictions: (
    request: {
      input: string;
      types?: string[];
      componentRestrictions?: { country: string };
    },
    callback: (
      predictions: GooglePlacePrediction[] | null,
      status?: string,
    ) => void,
  ) => void;
}

interface GooglePlacesDetailsService {
  getDetails: (
    request: { placeId: string; fields: string[] },
    callback: (place: GooglePlaceDetailsResult | null, status: string) => void,
  ) => void;
}

interface GoogleMapsWithPlaces {
  places?: {
    AutocompleteService: new () => GooglePlacesAutocompleteService;
    PlacesService: new (container: HTMLElement) => GooglePlacesDetailsService;
  };
}

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsWithPlaces;
    };
    __sandstoneGoogleMapsPromise?: Promise<void>;
  }
}

function getSelectedOptionLabel<T extends string>(
  options: Array<{ value: T; label: string }>,
  value: T,
): string {
  return (
    options.find((option) => option.value === value)?.label ??
    options[0]?.label ??
    ""
  );
}

export function HeroSection({
  veteransDay = false,
}: {
  veteransDay?: boolean;
}) {
  const router = useRouter();
  const [isNavigatingToMap, setIsNavigatingToMap] = useState(false);
  const hasTriggeredRedirectRef = useRef(false);
  const [searchValue, setSearchValue] = useState("");
  const [locationFilter, setLocationFilter] = useState<PropertySearchMarket>(
    DEFAULT_PROPERTY_SEARCH_MARKET,
  );
  const [filters, setFilters] = useState<
    PropertySearchPresetFilters & { listingType: "active" | "rental" }
  >({
    ...DEFAULT_PROPERTY_SEARCH_PRESET_FILTERS,
    listingType: "active",
  });
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [mapsReady, setMapsReady] = useState(false);
  const autocompleteServiceRef = useRef<GooglePlacesAutocompleteService | null>(
    null,
  );
  const placesServiceRef = useRef<GooglePlacesDetailsService | null>(null);

  useEffect(() => {
    router.prefetch(LISTINGS_MAP_PATH);
    router.prefetch("/rent");
  }, [router]);

  const mapsLoadTriggeredRef = useRef(false);

  // Loaded on-demand (first focus/interaction with the search field) instead
  // of on mount. This ~377 KiB script is not needed to render the hero and
  // was previously competing with the LCP image for main-thread time on
  // every homepage load, even for visitors who never use autocomplete.
  const loadGoogleMaps = () => {
    if (mapsLoadTriggeredRef.current) {
      return;
    }
    mapsLoadTriggeredRef.current = true;

    const googleMapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
    const existingMapsApi = window.google?.maps as
      | GoogleMapsWithPlaces
      | undefined;

    if (!googleMapsKey || typeof window === "undefined") {
      return;
    }

    if (existingMapsApi?.places) {
      autocompleteServiceRef.current =
        new existingMapsApi.places.AutocompleteService();
      placesServiceRef.current = new existingMapsApi.places.PlacesService(
        document.createElement("div"),
      );
      setMapsReady(true);
      return;
    }

    const existingPromise = window.__sandstoneGoogleMapsPromise;

    const loaderPromise =
      existingPromise ??
      new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
          googleMapsKey,
        )}&v=weekly&libraries=places`;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () =>
          reject(
            new Error(
              "Failed to load Google Maps. Verify NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.",
            ),
          );
        document.head.appendChild(script);
      });

    window.__sandstoneGoogleMapsPromise = loaderPromise;

    loaderPromise
      .then(() => {
        const mapsApi = window.google?.maps as GoogleMapsWithPlaces | undefined;
        if (!mapsApi?.places) {
          return;
        }
        autocompleteServiceRef.current =
          new mapsApi.places.AutocompleteService();
        placesServiceRef.current = new mapsApi.places.PlacesService(
          document.createElement("div"),
        );
        setMapsReady(true);
      })
      .catch(() => {
        // Silently fall back to simple text search if Maps fails.
      });
  };

  useEffect(() => {
    if (!isNavigatingToMap) {
      return;
    }

    const timeout = window.setTimeout(() => {
      hasTriggeredRedirectRef.current = false;
      setIsNavigatingToMap(false);
    }, 10000);

    return () => {
      window.clearTimeout(timeout);
    };
  }, [isNavigatingToMap]);

  const navigateToMap = (params: {
    search?: string;
    centerLat?: number;
    centerLng?: number;
    radiusMiles?: number;
  }) => {
    if (hasTriggeredRedirectRef.current) {
      return;
    }

    hasTriggeredRedirectRef.current = true;
    const href = buildListingsMapHref({
      ...params,
      market: locationFilter,
      filterPresets: filters,
      listingType: filters.listingType,
    });

    setIsNavigatingToMap(true);

    router.push(href);
  };

  const handleSearchSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmed = searchValue.trim();

    navigateToMap({
      search: trimmed,
    });
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.currentTarget.value;
    setSearchValue(value);

    const inferredMarket = inferPropertySearchMarketFromInput(value);
    if (inferredMarket && inferredMarket !== locationFilter) {
      setLocationFilter(inferredMarket);
    }

    if (!value.trim() || !mapsReady || !autocompleteServiceRef.current) {
      setSuggestions([]);
      return;
    }

    const autocompleteService = autocompleteServiceRef.current;
    autocompleteService.getPlacePredictions(
      {
        input: value,
        types: ["address"],
        componentRestrictions: { country: "us" },
      },
      (predictions) => {
        if (!predictions || predictions.length === 0) {
          setSuggestions([]);
          return;
        }

        const mapped: PlaceSuggestion[] = predictions
          .slice(0, 6)
          .map((prediction) => ({
            description: prediction.description,
            placeId: prediction.place_id,
          }));

        setSuggestions(mapped);
      },
    );
  };

  const handleSuggestionClick = (suggestion: PlaceSuggestion) => {
    setSearchValue(suggestion.description);

    const inferredMarket = inferPropertySearchMarketFromInput(
      suggestion.description,
    );
    if (inferredMarket && inferredMarket !== locationFilter) {
      setLocationFilter(inferredMarket);
    }

    setSuggestions([]);
  };

  const showTransition = isNavigatingToMap;
  const priceOptions = getPropertySearchPriceOptions(filters.listingType);

  if (veteransDay) {
    return (
      <section className={salute.hero} aria-labelledby="salute-refined-heading">
        <div className={salute.scene}>
          <Image
            unoptimized
            loading="eager"
            src="/campaigns/veterans-day/flag-refined.webp"
            alt="American flag with flowing folds against a deep navy backdrop"
            className={salute.background}
            fetchPriority="high"
            width={1536}
            height={1024}
          />
          <div className={salute.heroInner}>
            <p className={salute.eyebrow}>With honor. With gratitude.</p>
            <h1 id="salute-refined-heading" className={salute.heading}>
              To all who <span>served.</span>
            </h1>
            <p className={salute.intro}>
              For your courage, your commitment, and all you have given.{" "}
              <strong>Thank you.</strong>
            </p>
            <div className={salute.stars} aria-hidden="true">
              ★ ★ ★
            </div>
          </div>
        </div>
        <div className={salute.searchCard}>
          <h2>Your next chapter starts here.</h2>
          <form
            onSubmit={handleSearchSubmit}
            className={salute.searchForm}
            aria-busy={showTransition}
          >
            <div className={salute.field}>
              <Search className={salute.fieldIcon} aria-hidden="true" />
              <input
                type="search"
                name="search"
                placeholder="City, neighborhood or ZIP"
                aria-label="Search by city, neighborhood, address or ZIP code"
                className={salute.input}
                value={searchValue}
                onChange={handleInputChange}
                onFocus={loadGoogleMaps}
                autoComplete="off"
              />
              {suggestions.length > 0 ? (
                <ul
                  className={salute.suggestions}
                  aria-label="Suggested addresses"
                >
                  {suggestions.map((suggestion) => (
                    <li key={suggestion.placeId}>
                      <button
                        type="button"
                        onClick={() => handleSuggestionClick(suggestion)}
                      >
                        {suggestion.description}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <button
              type="submit"
              className={salute.submit}
              disabled={showTransition}
            >
              {showTransition ? "Finding homes…" : "Find a home"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
        </div>
      </section>
    );
  }

  return (
    <>
      <link
        rel="preload"
        as="image"
        href="/hero-home.webp"
        fetchPriority="high"
      />
      <section className="relative w-full overflow-hidden bg-[var(--sandstone-navy)]">
        <div className="relative w-full">
          <div className="relative min-h-[520px] w-full lg:min-h-[680px]">
            <picture className="absolute inset-0 block h-full w-full">
              <source
                media="(min-width: 1024px)"
                srcSet="/hero-home.webp"
                type="image/webp"
              />
              <Image
                fill
                unoptimized
                loading="eager"
                src="/hero-home.webp"
                alt="Luxury modern home in El Paso listed by Sandstone Real Estate"
                className="h-full w-full object-cover object-[center_45%] lg:object-[center_40%]"
                fetchPriority="high"
              />
            </picture>
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(to bottom, rgba(11, 21, 51, 0.78) 0%, rgba(11, 21, 51, 0.68) 45%, rgba(11, 21, 51, 0.25) 100%)",
              }}
              aria-hidden
            />

            <div
              className="absolute inset-x-0 top-0 h-56 bg-gradient-to-b from-[#0b1533]/80 to-transparent"
              aria-hidden
            />

            <div className="relative z-10 mx-auto w-full max-w-5xl px-5 pb-28 pt-28 text-center sm:px-8 lg:pb-14 lg:pt-[240px]">
              <h1 className="mx-auto max-w-3xl font-heading text-4xl font-bold leading-tight text-white drop-shadow-md sm:text-5xl lg:text-6xl">
                Find Your Home in El Paso
              </h1>
              <p
                className="mx-auto mt-4 max-w-2xl text-lg font-medium leading-relaxed text-white sm:text-xl"
                style={{ textShadow: "0 2px 8px rgba(0, 0, 0, 0.5)" }}
              >
                Local guidance for buying, selling, and relocating.
              </p>

              <form
                onSubmit={handleSearchSubmit}
                className="mx-auto mt-8 hidden w-full max-w-[760px] lg:block"
              >
                <div className="flex flex-col items-center">
                  <div className="relative w-full max-w-[670px]">
                    <div className="rounded-[999px] bg-white p-1.5 shadow-[0_22px_52px_-34px_rgba(0,0,0,0.68)]">
                      <div className="relative">
                        <input
                          type="search"
                          name="search"
                          value={searchValue}
                          onChange={handleInputChange}
                          onFocus={loadGoogleMaps}
                          placeholder={SEARCH_PLACEHOLDER}
                          className="h-[54px] w-full rounded-full border border-white bg-white pl-7 pr-14 font-heading text-[0.92rem] font-medium tracking-[0.01em] text-[var(--sandstone-charcoal)] placeholder:font-sans placeholder:text-[0.88rem] placeholder:font-normal placeholder:text-[var(--sandstone-charcoal)]/70 focus:border-[var(--sandstone-sand-gold)] focus:outline-none focus:ring-2 focus:ring-[var(--sandstone-sand-gold)]/28"
                          aria-label="Search by address or ZIP code"
                          autoComplete="off"
                        />

                        <button
                          type="submit"
                          className="absolute right-2 top-1/2 flex h-[40px] w-[40px] -translate-y-1/2 items-center justify-center rounded-full bg-[var(--sandstone-navy)] text-white shadow-[0_12px_24px_-18px_rgba(37,52,113,0.9)] transition hover:bg-[var(--sandstone-navy-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--sandstone-sand-gold)]"
                          aria-label="Search homes near this address"
                        >
                          <Search className="h-4.5 w-4.5" strokeWidth={2.2} />
                        </button>
                      </div>
                    </div>

                    {suggestions.length > 0 && (
                      <ul className="absolute left-0 right-0 top-[calc(100%+0.7rem)] z-20 max-h-64 overflow-y-auto rounded-[1.2rem] border border-[var(--sandstone-charcoal)]/12 bg-white/98 py-1.5 text-[0.84rem] text-[var(--sandstone-charcoal)] shadow-[0_24px_54px_-30px_rgba(0,0,0,0.62)]">
                        {suggestions.map((suggestion) => (
                          <li key={suggestion.placeId}>
                            <button
                              type="button"
                              className="block w-full px-4 py-2 text-left transition hover:bg-[var(--sandstone-off-white)]"
                              onClick={() => handleSuggestionClick(suggestion)}
                            >
                              {suggestion.description}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                    <div className="inline-flex items-center rounded-full border border-[var(--sandstone-charcoal)]/18 bg-[var(--sandstone-off-white)] p-1">
                      <button
                        type="button"
                        aria-pressed={filters.listingType === "active"}
                        onClick={() =>
                          setFilters((prev) => ({
                            ...prev,
                            listingType: "active",
                            pricePreset: "any",
                          }))
                        }
                        className={`rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sandstone-navy)] ${
                          filters.listingType === "active"
                            ? "bg-[var(--sandstone-navy)] text-white shadow-[0_2px_8px_-2px_rgba(37,52,113,0.5)]"
                            : "text-[var(--sandstone-charcoal)] hover:bg-[var(--sandstone-navy)]/10"
                        }`}
                      >
                        Buy
                      </button>
                      <button
                        type="button"
                        aria-pressed={filters.listingType === "rental"}
                        onClick={() =>
                          setFilters((prev) => ({
                            ...prev,
                            listingType: "rental",
                            pricePreset: "any",
                          }))
                        }
                        className={`rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sandstone-navy)] ${
                          filters.listingType === "rental"
                            ? "bg-[var(--sandstone-navy)] text-white shadow-[0_2px_8px_-2px_rgba(37,52,113,0.5)]"
                            : "text-[var(--sandstone-charcoal)] hover:bg-[var(--sandstone-navy)]/10"
                        }`}
                      >
                        Rent
                      </button>
                    </div>

                    <div className="relative group">
                      <div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-[var(--sandstone-charcoal)]/14 bg-white px-4 text-[0.84rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_30px_-24px_rgba(17,24,61,0.56)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                        <span>
                          {getSelectedOptionLabel(
                            priceOptions,
                            filters.pricePreset,
                          )}
                        </span>
                        <ChevronDown
                          aria-hidden
                          className="h-3.5 w-3.5 text-[var(--sandstone-charcoal)]/55"
                        />
                      </div>
                      <select
                        name="price"
                        aria-label="Filter by price"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={filters.pricePreset}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            pricePreset: e.target
                              .value as PropertySearchPresetFilters["pricePreset"],
                          }))
                        }
                      >
                        {priceOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative group">
                      <div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-[var(--sandstone-charcoal)]/14 bg-white px-4 text-[0.84rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_30px_-24px_rgba(17,24,61,0.56)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                        <span>
                          {getSelectedOptionLabel(
                            PROPERTY_SEARCH_BED_OPTIONS,
                            filters.bedsPreset,
                          )}
                        </span>
                        <ChevronDown
                          aria-hidden
                          className="h-3.5 w-3.5 text-[var(--sandstone-charcoal)]/55"
                        />
                      </div>
                      <select
                        name="beds"
                        aria-label="Filter by bedrooms"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={filters.bedsPreset}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            bedsPreset: e.target
                              .value as PropertySearchPresetFilters["bedsPreset"],
                          }))
                        }
                      >
                        {PROPERTY_SEARCH_BED_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="relative group">
                      <div className="inline-flex h-9 items-center gap-0.5 rounded-full border border-[var(--sandstone-charcoal)]/14 bg-white px-4 text-[0.84rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_30px_-24px_rgba(17,24,61,0.56)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                        <span>
                          {getSelectedOptionLabel(
                            PROPERTY_SEARCH_BATH_OPTIONS,
                            filters.bathsPreset,
                          )}
                        </span>
                        <ChevronDown
                          aria-hidden
                          className="h-3.5 w-3.5 text-[var(--sandstone-charcoal)]/55"
                        />
                      </div>
                      <select
                        name="baths"
                        aria-label="Filter by bathrooms"
                        className="absolute inset-0 cursor-pointer opacity-0"
                        value={filters.bathsPreset}
                        onChange={(e) =>
                          setFilters((prev) => ({
                            ...prev,
                            bathsPreset: e.target
                              .value as PropertySearchPresetFilters["bathsPreset"],
                          }))
                        }
                      >
                        {PROPERTY_SEARCH_BATH_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </form>
            </div>
            <div
              className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-b from-transparent via-[var(--sandstone-navy)]/50 via-60% to-[var(--sandstone-navy)] lg:hidden"
              aria-hidden
            />
          </div>
        </div>

        <div className="relative z-30 bg-transparent px-4 pb-7 pt-0 lg:hidden">
          <form
            onSubmit={handleSearchSubmit}
            className="mx-auto -mt-16 w-full max-w-[430px]"
          >
            <div className="relative">
              <div className="rounded-full bg-white shadow-[0_18px_44px_-20px_rgba(0,0,0,0.65)]">
                <input
                  type="search"
                  name="search"
                  placeholder={SEARCH_PLACEHOLDER}
                  value={searchValue}
                  onChange={handleInputChange}
                  onFocus={loadGoogleMaps}
                  className="h-[76px] w-full rounded-full border border-white bg-white pl-7 pr-20 text-[0.98rem] text-[var(--sandstone-charcoal)] placeholder:text-[var(--sandstone-charcoal)]/70 focus:border-[var(--sandstone-sand-gold)] focus:outline-none focus:ring-2 focus:ring-[var(--sandstone-sand-gold)]/28"
                  aria-label="Search by address or ZIP code"
                  autoComplete="off"
                />

                <button
                  type="submit"
                  className="absolute right-3 top-1/2 flex h-[54px] w-[54px] -translate-y-1/2 items-center justify-center rounded-full bg-[var(--sandstone-navy)] text-white shadow-[0_12px_28px_-18px_rgba(37,52,113,0.9)] transition hover:bg-[var(--sandstone-navy-deep)] focus:outline-none focus:ring-2 focus:ring-[var(--sandstone-sand-gold)]"
                  aria-label="Search homes near this address"
                >
                  <Search className="h-6 w-6" strokeWidth={2.2} />
                </button>
              </div>

              {suggestions.length > 0 && (
                <ul className="absolute left-0 right-0 top-[calc(100%+0.7rem)] z-40 max-h-64 overflow-y-auto rounded-[1.2rem] border border-[var(--sandstone-charcoal)]/12 bg-white/98 py-1.5 text-[0.84rem] text-[var(--sandstone-charcoal)] shadow-[0_24px_54px_-30px_rgba(0,0,0,0.62)]">
                  {suggestions.map((suggestion) => (
                    <li key={suggestion.placeId}>
                      <button
                        type="button"
                        className="block w-full px-4 py-2 text-left transition hover:bg-[var(--sandstone-off-white)]"
                        onClick={() => handleSuggestionClick(suggestion)}
                      >
                        {suggestion.description}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="mt-5 hidden grid-cols-2 gap-3">
              <div className="col-span-2 inline-flex w-full items-center rounded-full border border-[var(--sandstone-charcoal)]/12 bg-white p-1 shadow-[0_14px_34px_-22px_rgba(0,0,0,0.6)]">
                <button
                  type="button"
                  aria-pressed={filters.listingType === "active"}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      listingType: "active",
                      pricePreset: "any",
                    }))
                  }
                  className={`flex-1 rounded-full px-4 py-3 text-[0.95rem] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sandstone-navy)] ${
                    filters.listingType === "active"
                      ? "bg-[var(--sandstone-navy)] text-white shadow-[0_4px_14px_-6px_rgba(37,52,113,0.75)]"
                      : "text-[var(--sandstone-charcoal)] hover:bg-[var(--sandstone-navy)]/10"
                  }`}
                >
                  Buy
                </button>
                <button
                  type="button"
                  aria-pressed={filters.listingType === "rental"}
                  onClick={() =>
                    setFilters((prev) => ({
                      ...prev,
                      listingType: "rental",
                      pricePreset: "any",
                    }))
                  }
                  className={`flex-1 rounded-full px-4 py-3 text-[0.95rem] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sandstone-navy)] ${
                    filters.listingType === "rental"
                      ? "bg-[var(--sandstone-navy)] text-white shadow-[0_4px_14px_-6px_rgba(37,52,113,0.75)]"
                      : "text-[var(--sandstone-charcoal)] hover:bg-[var(--sandstone-navy)]/10"
                  }`}
                >
                  Rent
                </button>
              </div>

              <div className="relative group w-full">
                <div className="flex h-[50px] w-full items-center justify-between gap-1 rounded-full border border-[var(--sandstone-charcoal)]/12 bg-white px-5 text-[0.95rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_34px_-22px_rgba(0,0,0,0.6)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                  <span>
                    {filters.pricePreset === "any"
                      ? "Price"
                      : getSelectedOptionLabel(
                          priceOptions,
                          filters.pricePreset,
                        )}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="h-4 w-4 text-[var(--sandstone-charcoal)]/65"
                  />
                </div>
                <select
                  name="price"
                  aria-label="Filter by price"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={filters.pricePreset}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      pricePreset: e.target
                        .value as PropertySearchPresetFilters["pricePreset"],
                    }))
                  }
                >
                  {priceOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative group w-full">
                <div className="flex h-[50px] w-full items-center justify-between gap-1 rounded-full border border-[var(--sandstone-charcoal)]/12 bg-white px-5 text-[0.95rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_34px_-22px_rgba(0,0,0,0.6)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                  <span>
                    {filters.bedsPreset === "any"
                      ? "Beds"
                      : getSelectedOptionLabel(
                          PROPERTY_SEARCH_BED_OPTIONS,
                          filters.bedsPreset,
                        )}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="h-4 w-4 text-[var(--sandstone-charcoal)]/65"
                  />
                </div>
                <select
                  name="beds"
                  aria-label="Filter by bedrooms"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={filters.bedsPreset}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      bedsPreset: e.target
                        .value as PropertySearchPresetFilters["bedsPreset"],
                    }))
                  }
                >
                  {PROPERTY_SEARCH_BED_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative group w-full">
                <div className="flex h-[50px] w-full items-center justify-between gap-1 rounded-full border border-[var(--sandstone-charcoal)]/12 bg-white px-5 text-[0.95rem] font-medium text-[var(--sandstone-charcoal)] shadow-[0_14px_34px_-22px_rgba(0,0,0,0.6)] transition group-focus-within:ring-2 group-focus-within:ring-[var(--sandstone-navy)] group-focus-within:ring-offset-2">
                  <span>
                    {filters.bathsPreset === "any"
                      ? "Baths"
                      : getSelectedOptionLabel(
                          PROPERTY_SEARCH_BATH_OPTIONS,
                          filters.bathsPreset,
                        )}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className="h-4 w-4 text-[var(--sandstone-charcoal)]/65"
                  />
                </div>
                <select
                  name="baths"
                  aria-label="Filter by bathrooms"
                  className="absolute inset-0 cursor-pointer opacity-0"
                  value={filters.bathsPreset}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      bathsPreset: e.target
                        .value as PropertySearchPresetFilters["bathsPreset"],
                    }))
                  }
                >
                  {PROPERTY_SEARCH_BATH_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>
        </div>
      </section>

      {showTransition && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center bg-[color:rgba(37,52,113,0.28)] backdrop-blur-md">
          <div className="mx-4 w-full max-w-[430px] rounded-[1.85rem] border border-white/62 bg-white/92 px-8 py-7 text-center shadow-[0_28px_70px_-28px_rgba(17,24,61,0.6)]">
            <span
              aria-hidden
              className="mx-auto block h-12 w-12 animate-spin rounded-full border-[3px] border-[var(--sandstone-sand-gold)]/26 border-t-[var(--sandstone-sand-gold)]"
            />
            <p className="mt-4 font-heading text-xl font-bold text-[var(--sandstone-navy)]">
              Opening map search
            </p>
            <p className="mt-1 text-sm text-[var(--sandstone-charcoal)]/74">
              Loading available homes near{" "}
              {getPropertySearchMarketLabel(locationFilter)}.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
