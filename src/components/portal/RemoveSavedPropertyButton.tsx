"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, LoaderCircle } from "lucide-react";
import { removeSavedProperty } from "@/actions/saved-properties";

export function RemoveSavedPropertyButton({
  listingId,
}: {
  listingId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function handleRemove() {
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await removeSavedProperty(listingId);

      if (result.requiresLogin) {
        router.push("/login");
        return;
      }

      if (!result.success) {
        setMessage(result.message || "Unable to remove property.");
        return;
      }

      router.refresh();
    } catch {
      setMessage("Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        onClick={handleRemove}
        disabled={busy}
        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-gray-600 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
      >
        {busy ? (
          <LoaderCircle size={16} className="animate-spin" />
        ) : (
          <Trash2 size={16} />
        )}
        Remove
      </button>

      {message && (
        <p role="status" className="mt-1 text-xs text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}