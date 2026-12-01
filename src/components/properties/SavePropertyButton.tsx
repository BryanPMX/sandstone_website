"use client";

import { Heart, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getSavedPropertyStatus,
  saveProperty,
  removeSavedProperty,
} from "@/actions/saved-properties";

type SavePropertyButtonProps = {
  listingId: string;
  sparkId?: string;
  source?: string;
};

export function SavePropertyButton({
  listingId,
  sparkId,
  source,
}: SavePropertyButtonProps) {
  const router = useRouter();

  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    getSavedPropertyStatus(listingId)
      .then((result) => {
        if (cancelled) return;

        if (result.success) {
          setSaved(Boolean(result.saved));
        } else if (!result.requiresLogin) {
          setMessage("Unable to check saved status.");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMessage("Unable to check saved status.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [listingId]);

  async function handleToggle() {
    if (busy || loading) return;

    setBusy(true);
    setMessage("");

    try {
      const result = saved
        ? await removeSavedProperty(listingId)
        : await saveProperty(listingId, sparkId, source);

      if (result.requiresLogin) {
        router.push("/login");
        return;
      }

      if (!result.success) {
        setMessage(result.message || "Please try again.");
        return;
      }

      setSaved(Boolean(result.saved));
      router.refresh();
    } catch {
      setMessage("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  if (/^demo-/i.test(listingId)) {
    return null;
  }

  const label = saved
    ? "Remove saved property"
    : "Save property";

  return (
    <div className="absolute right-3 top-12 z-10">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy || loading}
        aria-label={label}
        aria-pressed={saved}
        title={label}
        className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[var(--sandstone-navy)] shadow-md transition hover:scale-105 hover:bg-[var(--sandstone-off-white)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sandstone-sand-gold)] disabled:cursor-wait disabled:opacity-70"
      >
        {busy || loading ? (
          <LoaderCircle
            size={19}
            className="animate-spin"
          />
        ) : (
          <Heart
            size={20}
            fill={saved ? "currentColor" : "none"}
          />
        )}
      </button>

      {message && (
        <p
          role="status"
          className="absolute right-0 mt-2 w-44 rounded-lg bg-white p-2 text-xs text-[var(--sandstone-charcoal)] shadow-lg"
        >
          {message}
        </p>
      )}
    </div>
  );
}