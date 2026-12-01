"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  CalendarDays,
  CheckCircle2,
  LoaderCircle,
  Info,
} from "lucide-react";
import { requestShowing } from "@/actions/showings";

type RequestShowingFormProps = {
  listingId: string;
  sparkId?: string;
  source?: string;
};

const TIME_ZONE = "America/Denver";

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const appointmentFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function mountainDateTimeToUtc(date: string, time: string) {
  const target = `${date}T${time}`;

  for (const offset of ["-07:00", "-06:00"]) {
    const candidate = new Date(`${target}:00${offset}`);

    if (!Number.isFinite(candidate.getTime())) continue;

    const parts = Object.fromEntries(
      appointmentFormatter
        .formatToParts(candidate)
        .map(({ type, value }) => [type, value])
    );

    const local =
      `${parts.year}-${parts.month}-${parts.day}` +
      `T${parts.hour}:${parts.minute}`;

    if (local === target) {
      return candidate.toISOString();
    }
  }

  return null;
}

const timeOptions = Array.from({ length: 19 }, (_, index) => {
  const hour = 9 + Math.floor(index / 2);
  const minute = index % 2 === 0 ? "00" : "30";

  return {
    value: `${String(hour).padStart(2, "0")}:${minute}`,
    label: `${hour > 12 ? hour - 12 : hour}:${minute} ${hour >= 12 ? "PM" : "AM"}`,
  };
});

export function RequestShowingForm({
  listingId,
  sparkId,
  source,
}: RequestShowingFormProps) {
  const [dateLimits] = useState(() => {
    const now = Date.now();

    return {
      min: dateFormatter.format(new Date(now)),
      max: dateFormatter.format(new Date(now + 90 * 86400000)),
    };
  });

  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [requiresLogin, setRequiresLogin] = useState(false);
  const [message, setMessage] = useState("");

  if (/^demo-/i.test(listingId)) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (busy || success) return;

    setMessage("");
    setRequiresLogin(false);

    const requestedAt = mountainDateTimeToUtc(date, time);

    if (!requestedAt) {
      setMessage("Please select a valid date and time.");
      return;
    }

    if (new Date(requestedAt).getTime() <= Date.now()) {
      setMessage("Please select a future appointment.");
      return;
    }

    setBusy(true);

    try {
      const result = await requestShowing({
        listingId,
        sparkId,
        source,
        requestedAt,
        notes,
      });

      setMessage(result.message);
      setRequiresLogin(Boolean(result.requiresLogin));

      if (result.success) {
        setSuccess(true);
      }
    } catch {
      setMessage("Unable to submit your request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const fieldClass =
    "w-full rounded-xl border border-gray-200 bg-white px-3 py-3 text-sm text-gray-700 focus:border-sandstone-navy focus:outline-none focus:ring-1 focus:ring-sandstone-navy";

  return (
    <section
      id="request-showing"
      className="scroll-mt-28 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sandstone-off-white">
          <CalendarDays
            size={23}
            className="text-sandstone-navy"
          />
        </div>

        <div>
          <h2 className="font-heading text-xl font-bold text-sandstone-navy">
            Request a Showing
          </h2>
          <p className="mt-1 text-xs text-gray-500">
            Experience this property in person.
          </p>
        </div>
      </div>

      {success ? (
        <div
          role="status"
          className="mt-5 rounded-xl border border-green-200 bg-green-50 p-5 text-center"
        >
          <CheckCircle2
            size={32}
            className="mx-auto text-green-700"
          />

          <h3 className="mt-3 font-semibold text-green-800">
            Request submitted
          </h3>

          <p className="mt-2 text-sm text-green-700">
            Your appointment is pending agent approval.
          </p>

          <Link
            href="/portal/showings"
            className="mt-4 inline-flex rounded-lg bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white hover:opacity-90"
          >
            View My Showings
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mt-5 space-y-4"
        >
          <div>
            <label
              htmlFor="showing-date"
              className="mb-2 block text-sm font-medium text-sandstone-navy"
            >
              Preferred date
            </label>

            <input
              id="showing-date"
              type="date"
              required
              min={dateLimits.min}
              max={dateLimits.max}
              value={date}
              onChange={(event) => setDate(event.target.value)}
              disabled={busy}
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="showing-time"
              className="mb-2 block text-sm font-medium text-sandstone-navy"
            >
              Preferred time (El Paso time)
            </label>

            <select
              id="showing-time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
              disabled={busy}
              className={fieldClass}
            >
              <option value="">Select a time</option>

              {timeOptions.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                >
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="showing-notes"
              className="mb-2 block text-sm font-medium text-sandstone-navy"
            >
              Additional notes (optional)
            </label>

            <textarea
              id="showing-notes"
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              disabled={busy}
              placeholder="Anything we should know before your showing?"
              className={`${fieldClass} resize-y`}
            />

            <p className="mt-1 text-right text-xs text-gray-400">
              {notes.length}/1000
            </p>
          </div>

          {message && (
            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
            >
              <p>{message}</p>

              {requiresLogin && (
                <Link
                  href="/login"
                  className="mt-2 inline-block font-semibold underline"
                >
                  Sign in to your account
                </Link>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sandstone-navy px-5 py-3.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {busy ? (
              <>
                <LoaderCircle
                  size={18}
                  className="animate-spin"
                />
                Submitting request...
              </>
            ) : (
              <>
                <CalendarDays size={18} />
                Request Showing
              </>
            )}
          </button>

          <div className="flex items-start gap-2 rounded-xl bg-sandstone-off-white p-3">
            <Info
              size={16}
              className="mt-0.5 shrink-0 text-sandstone-bronze"
            />
            <p className="text-xs leading-relaxed text-gray-600">
              Your preferred appointment is subject to agent
              approval. Submitting a request does not confirm
              a showing.
            </p>
          </div>
        </form>
      )}
    </section>
  );
}