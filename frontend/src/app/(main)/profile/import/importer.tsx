"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { Field, FormError } from "@/components/ui";
import { readLinkedInPdf, saveLinkedInImport, type Imported, type ImportedExperience } from "./actions";

type Have = {
  headline: string | null;
  about: string | null;
  linkedin_url: string | null;
  experiences: string[];
  skills: string[];
};
type Row = ImportedExperience & { keep: boolean; already: boolean };

const TYPES = [
  ["internship", "Internship"],
  ["apprenticeship", "Apprenticeship"],
  ["job", "Job"],
  ["volunteer", "Volunteer"],
  ["other", "Other"],
] as const;

/** Upload the PDF, then a preview where the member ticks and corrects what to save. */
export function Importer({ have }: { have: Have }) {
  const [data, setData] = useState<Imported | null>(null);
  const [error, setError] = useState<string>();
  const [reading, startReading] = useTransition();
  const [saving, startSaving] = useTransition();

  // the preview (filled when the PDF has been read)
  const [headline, setHeadline] = useState({ keep: false, value: "" });
  const [about, setAbout] = useState({ keep: false, value: "" });
  const [link, setLink] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [skills, setSkills] = useState<{ name: string; keep: boolean; already: boolean }[]>([]);

  function read(form: FormData) {
    setError(undefined);
    startReading(async () => {
      const res = await readLinkedInPdf(form);
      if ("error" in res) return setError(res.error);
      const d = res.data;
      setData(d);
      // Fill only what is empty on the profile now; the member can tick the rest.
      setHeadline({
        keep: !!d.headline && !have.headline,
        value: d.headline ?? "",
      });
      setAbout({ keep: !!d.about && !have.about, value: d.about ?? "" });
      setLink(!!d.linkedin_url && !have.linkedin_url);
      setRows(
        d.experiences.map((e) => {
          const already = have.experiences.includes(`${e.title}|${e.company ?? ""}`.toLowerCase());
          return { ...e, keep: !already, already };
        }),
      );
      setSkills(
        d.skills.map((name) => {
          const already = have.skills.includes(name.toLowerCase());
          return { name, keep: !already, already };
        }),
      );
    });
  }

  function save() {
    setError(undefined);
    startSaving(async () => {
      const res = await saveLinkedInImport({
        headline: headline.keep ? headline.value : undefined,
        about: about.keep ? about.value : undefined,
        linkedin_url: link ? data?.linkedin_url : undefined,
        experiences: rows
          .filter((r) => r.keep)
          .map((r) => ({
            title: r.title,
            company: r.company,
            type: r.type,
            start: r.start,
            end: r.end,
            current: r.current,
            description: r.description,
          })),
        skills: skills.filter((s) => s.keep && !s.already).map((s) => s.name),
      });
      if (res?.error) setError(res.error);
    });
  }

  const edit = (i: number, patch: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const chosen =
    [headline.keep, about.keep, link].filter(Boolean).length +
    rows.filter((r) => r.keep).length +
    skills.filter((s) => s.keep && !s.already).length;

  if (!data) {
    return (
      <section className="card p-5 sm:p-6">
        <h2 className="section-title mb-3">2. Upload it</h2>
        <form action={read} className="space-y-3">
          <FormError error={error} />
          <label className="block">
            <span className="sr-only">Your LinkedIn PDF</span>
            <input
              name="pdf"
              type="file"
              accept="application/pdf,.pdf"
              required
              className="input file:mr-3 file:border-0 file:bg-surface-2 file:px-3 file:py-1 file:font-semibold"
            />
          </label>
          <button type="submit" disabled={reading} className="btn-primary">
            <Icon name="sparkle" size={16} /> {reading ? "Reading your profile…" : "Read my PDF"}
          </button>
          {reading && (
            <p className="text-sm text-muted" role="status">
              This usually takes a few seconds. The first time in a while it can take up to a minute, while the AI service wakes
              up.
            </p>
          )}
        </form>
      </section>
    );
  }

  return (
    <section className="card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="section-title">2. Check what we found</h2>
        <p className="text-sm text-muted">
          Untick anything you do not want, and fix anything that is wrong. Nothing is saved until you click Save.
        </p>
      </div>
      <FormError error={error} />

      {data.headline && (
        <Choice keep={headline.keep} onKeep={(keep) => setHeadline({ ...headline, keep })} label="Headline" now={have.headline}>
          <input
            value={headline.value}
            onChange={(e) => setHeadline({ ...headline, value: e.target.value })}
            maxLength={220}
            className="input"
            aria-label="Headline"
          />
        </Choice>
      )}
      {data.about && (
        <Choice
          keep={about.keep}
          onKeep={(keep) => setAbout({ ...about, keep })}
          label="About"
          now={have.about ? "you already have an About text" : null}
        >
          <textarea
            value={about.value}
            onChange={(e) => setAbout({ ...about, value: e.target.value })}
            rows={4}
            maxLength={2000}
            className="input"
            aria-label="About"
          />
        </Choice>
      )}
      {data.linkedin_url && (
        <Choice keep={link} onKeep={setLink} label="LinkedIn link" now={have.linkedin_url}>
          <p className="text-sm break-all">{data.linkedin_url}</p>
        </Choice>
      )}

      <div>
        <h3 className="label mb-2">Internships and jobs ({rows.length})</h3>
        {!rows.length && <p className="text-sm text-muted">We did not find any in your PDF.</p>}
        <ul className="space-y-3">
          {rows.map((r, i) => (
            <li key={i} className={`border p-3 ${r.keep ? "border-line" : "border-dashed border-line opacity-70"}`}>
              <label className="mb-2 flex items-center gap-2 font-semibold text-heading">
                <input
                  type="checkbox"
                  checked={r.keep}
                  onChange={(e) => edit(i, { keep: e.target.checked })}
                  className="size-4 accent-brand"
                />
                {r.title}
                {r.company ? ` at ${r.company}` : ""}
                {r.already && <span className="chip text-xs">Already on your profile</span>}
              </label>
              {r.keep && (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Title">
                      <input
                        value={r.title}
                        onChange={(e) => edit(i, { title: e.target.value })}
                        maxLength={150}
                        className="input"
                      />
                    </Field>
                    <Field label="Company">
                      <input
                        value={r.company ?? ""}
                        onChange={(e) => edit(i, { company: e.target.value || null })}
                        maxLength={120}
                        className="input"
                      />
                    </Field>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="Type">
                      <select value={r.type} onChange={(e) => edit(i, { type: e.target.value as Row["type"] })} className="input">
                        {TYPES.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Start">
                      <input
                        type="month"
                        value={r.start ?? ""}
                        onChange={(e) => edit(i, { start: e.target.value || null })}
                        className="input"
                      />
                    </Field>
                    <Field label="End">
                      <input
                        type="month"
                        value={r.end ?? ""}
                        disabled={r.current}
                        onChange={(e) => edit(i, { end: e.target.value || null })}
                        className="input"
                      />
                    </Field>
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={r.current}
                      onChange={(e) =>
                        edit(i, {
                          current: e.target.checked,
                          end: e.target.checked ? null : r.end,
                        })
                      }
                      className="size-4 accent-brand"
                    />
                    I work here now
                  </label>
                  {r.description && (
                    <Field label="Description">
                      <textarea
                        value={r.description}
                        onChange={(e) => edit(i, { description: e.target.value || null })}
                        rows={2}
                        maxLength={1500}
                        className="input"
                      />
                    </Field>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <h3 className="label mb-2">Skills ({skills.length})</h3>
        {!skills.length && <p className="text-sm text-muted">We did not find any in your PDF.</p>}
        <div className="flex flex-wrap gap-1.5">
          {skills.map((s, i) => (
            <label
              key={s.name}
              className={`chip has-checked:border-brand has-checked:bg-brand-soft has-checked:text-brand ${s.already ? "opacity-60" : "cursor-pointer"}`}
              title={s.already ? "Already on your profile" : undefined}
            >
              <input
                type="checkbox"
                checked={s.keep && !s.already}
                disabled={s.already}
                onChange={(e) => setSkills((all) => all.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))}
                className="sr-only"
              />
              {s.keep && !s.already && <Icon name="check" size={12} />} {s.name}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">
          LinkedIn&apos;s PDF lists only your top skills; you can add more later in Edit profile.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
        <button type="button" onClick={save} disabled={saving || !chosen} className="btn-primary">
          {saving ? "Saving…" : `Save to my profile (${chosen})`}
        </button>
        <button type="button" onClick={() => setData(null)} disabled={saving} className="btn-outline">
          Start again
        </button>
      </div>
    </section>
  );
}

function Choice({
  keep,
  onKeep,
  label,
  now,
  children,
}: {
  keep: boolean;
  onKeep: (keep: boolean) => void;
  label: string;
  now: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className={`border p-3 ${keep ? "border-line" : "border-dashed border-line opacity-70"}`}>
      <label className="mb-2 flex items-center gap-2 font-semibold text-heading">
        <input type="checkbox" checked={keep} onChange={(e) => onKeep(e.target.checked)} className="size-4 accent-brand" />
        {label}
        {now && <span className="text-xs font-normal text-muted">(now: {now}; ticking replaces it)</span>}
      </label>
      {keep && children}
    </div>
  );
}
