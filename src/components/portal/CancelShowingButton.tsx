"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, XCircle } from "lucide-react";
import { cancelShowing } from "@/actions/showings";

export function CancelShowingButton({
  requestId,
}: {
  requestId: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");

  async function handleCancel() {
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const result = await cancelShowing(requestId);

      if (result.requiresLogin) {
        router.push("/login");
        return;
      }

      if (result.success) {
        setConfirming(false);
        router.refresh();
      } else {
        setMessage(result.message);
      }
    } catch {
      setMessage("Unable to cancel this request.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      {confirming ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3">
          <p className="text-sm text-red-800">
            Are you sure you want to cancel this showing request?
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCancel}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy && (
                <LoaderCircle size={15} className="animate-spin" />
              )}
              Yes, cancel
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700"
            >
              Keep request
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700 transition hover:bg-red-50"
        >
          <XCircle size={16} />
          Cancel Request
        </button>
      )}

      {message && (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}