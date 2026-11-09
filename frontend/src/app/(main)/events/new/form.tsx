"use client";

import { useActionState } from "react";
import { createEvent, type EventState } from "../actions";

export function EventForm() {
  const [state, action, pending] = useActionState<EventState, FormData>(createEvent, undefined);
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="label">Title</span>
        <input name="title" required minLength={4} maxLength={150} className="input" placeholder="e.g. From HTU to Big Tech: alumni panel" />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="label">Date</span>
          <input name="date" type="date" required className="input" />
        </label>
        <label className="block">
          <span className="label">Time (Amman)</span>
          <input name="time" type="time" required className="input" defaultValue="16:00" />
        </label>
        <label className="block">
          <span className="label">Seats</span>
          <input name="capacity" type="number" min={1} max={5000} className="input" placeholder="No limit" />
        </label>
      </div>
      <label className="block">
        <span className="label">Location</span>
        <input name="location" maxLength={200} className="input" placeholder="HTU, Building S, Room 201 — or an online link" />
      </label>
      <label className="block">
        <span className="label">Description</span>
        <textarea name="description" rows={5} maxLength={3000} className="input" placeholder="What will people learn? Who is it for?" />
      </label>
      {state?.error && <p className="text-sm text-danger">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary">
        {pending ? "Creating…" : "Create event"}
      </button>
    </form>
  );
}
