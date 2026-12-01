"use client";

import { useState } from "react";

type Task = {
  title: string;
  description: string | null;
  priority: string;
  due_at: string | null;
};

function localDate(value?: string | null) {
  if (!value) return "";

  const date = new Date(value);
  const offset = date.getTimezoneOffset() * 60000;

  return new Date(date.getTime() - offset)
    .toISOString()
    .slice(0, 16);
}

export default function TaskFields({
  task,
}: {
  task?: Task;
}) {
  const [due, setDue] = useState(
    localDate(task?.due_at)
  );

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium">
        Task title
        <input
          name="title"
          defaultValue={task?.title ?? ""}
          required
          maxLength={200}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </label>

      <label className="block text-sm font-medium">
        Description
        <textarea
          name="description"
          defaultValue={task?.description ?? ""}
          maxLength={5000}
          rows={3}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </label>

      <label className="block text-sm font-medium">
        Priority
        <select
          name="priority"
          defaultValue={task?.priority ?? "normal"}
          className="mt-2 w-full rounded-lg border p-3"
        >
          <option value="low">Low</option>
          <option value="normal">Normal</option>
          <option value="high">High</option>
          <option value="urgent">Urgent</option>
        </select>
      </label>

      <label className="block text-sm font-medium">
        Due date and time
        <input
          type="datetime-local"
          value={due}
          onChange={(event) => setDue(event.target.value)}
          className="mt-2 w-full rounded-lg border p-3"
        />
      </label>

      <input
        type="hidden"
        name="dueAt"
        value={due ? new Date(due).toISOString() : ""}
      />

      <p className="text-xs text-gray-500">
        Deadline entry uses your device time zone.
      </p>
    </div>
  );
}