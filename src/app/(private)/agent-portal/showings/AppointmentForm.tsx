"use client";

import { useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      disabled={pending}
      className="rounded-lg bg-[#253471] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
    >
      {pending ? "Saving..." : label}
    </button>
  );
}

export default function AppointmentForm({
  action,
  label,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  label: string;
  children?: ReactNode;
}) {
  const [value, setValue] = useState("");

  const date = value ? new Date(value) : null;

  const appointment =
    date && Number.isFinite(date.getTime())
      ? date.toISOString()
      : "";

  const timeZone =
    Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <form action={action} className="space-y-3">
      {children}
      <label className="block text-sm font-medium">
        Appointment date and time
        <input
          type="datetime-local"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          required
          className="mt-2 w-full rounded-lg border px-3 py-3 text-sm"
        />
      </label>

      <input
        type="hidden"
        name="appointment"
        value={appointment}
      />

      <p className="text-xs text-gray-500">
        Your device time zone: {timeZone}
      </p>

      <SubmitButton label={label} />
    </form>
  );
}