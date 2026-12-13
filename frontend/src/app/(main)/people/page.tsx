import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Icon } from "@/components/icons";
import { PersonRow } from "@/components/people";
import { requireProfile } from "@/lib/auth";
import { getMajors, PAGE_SIZE, searchByMeaning, searchPeople, type MeaningCard, type PeopleFilters } from "@/lib/data";

export const metadata: Metadata = { title: "People" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function PeoplePage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="card h-96 animate-pulse" />}>
      <People searchParams={searchParams} />
    </Suspense>
  );
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

async function People({ searchParams }: { searchParams: SP }) {
  await requireProfile();
  const sp = await searchParams;
  const f: PeopleFilters = {
    q: one(sp.q),
    stage: one(sp.stage),
    major: one(sp.major),
    year: one(sp.year),
    skill: one(sp.skill),
    company: one(sp.company),
    mode: one(sp.mode) === "meaning" ? "meaning" : undefined,
    page: Number(one(sp.page)) || 1,
  };
  // Search by meaning needs a sentence and the AI service; without either, normal search is used and the page says why.
  const byMeaning = f.mode === "meaning" && (f.q?.length ?? 0) >= 3;
  const [meaning, majors] = await Promise.all([byMeaning ? searchByMeaning(f) : null, getMajors()]);
  const fellBack = f.mode === "meaning" && !meaning;
  const { people, total, page } = meaning
    ? { people: meaning, total: meaning.length, page: 1 }
    : await searchPeople(f);
  const pages = meaning ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hrefFor = (n: number) => {
    const qs = new URLSearchParams(Object.entries({ ...f, page: String(n) }).filter(([, v]) => v) as [string, string][]);
    return `/people?${qs}`;
  };
  const filtered = Object.entries(f).some(([k, v]) => k !== "page" && v);

  return (
    <div className="grid gap-6 md:grid-cols-[260px_1fr]">
      <aside>
        <form className="card space-y-4 p-4 md:sticky md:top-24" action="/people">
          <h2 className="font-bold text-heading">Filters</h2>
          <Field label={f.mode === "meaning" ? "Describe who you are looking for" : "Name or keyword"}>
            <input
              name="q"
              defaultValue={f.q}
              className="input"
              placeholder={f.mode === "meaning" ? "e.g. people who built chatbots" : "e.g. data analyst"}
            />
          </Field>
          <fieldset>
            <legend className="label">Search by</legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg border border-line p-1 text-sm">
              <ModeOption value="" label="Words" checked={!f.mode} />
              <ModeOption value="meaning" label="Meaning (AI)" checked={f.mode === "meaning"} />
            </div>
            <p className="mt-1 text-xs text-muted">
              {f.mode === "meaning"
                ? "Finds people whose background is close in meaning, even with different words."
                : "Matches names, headlines and majors."}
            </p>
          </fieldset>
          <Field label="Stage">
            <select name="stage" defaultValue={f.stage ?? ""} className="input">
              <option value="">Any</option>
              <option value="student">Students</option>
              <option value="intern">Interns</option>
              <option value="graduate">Graduates</option>
            </select>
          </Field>
          <Field label="Major">
            <select name="major" defaultValue={f.major ?? ""} className="input">
              <option value="">Any</option>
              {majors.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Field>
          <Field label="Class of">
            <input name="year" type="number" min={2015} max={2035} defaultValue={f.year} className="input" placeholder="e.g. 2024" />
          </Field>
          <Field label="Skill">
            <input name="skill" defaultValue={f.skill} className="input" placeholder="e.g. Python" />
          </Field>
          <Field label="Company">
            <input name="company" defaultValue={f.company} className="input" placeholder="e.g. Zain" />
          </Field>
          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1">Show results</button>
            {filtered && (
              <Link href="/people" className="btn-ghost">Clear</Link>
            )}
          </div>
        </form>
      </aside>

      <section className="card min-w-0">
        <header className="flex items-baseline justify-between border-b border-line p-4">
          <h1 className="text-xl font-bold text-heading">People</h1>
          <p className="text-sm text-muted">
            {meaning
              ? `${total} closest in meaning`
              : `${total} result${total === 1 ? "" : "s"}`}
          </p>
        </header>
        {fellBack && (
          <p className="border-b border-line bg-surface-2 px-4 py-2 text-sm" role="status">
            {(f.q?.length ?? 0) < 3
              ? "Type a short sentence (3 letters or more) to search by meaning. Showing normal results."
              : "Search by meaning is not available right now, so these are normal search results."}
          </p>
        )}
        {people.length ? (
          <div className="divide-y divide-line">
            {people.map((p) =>
              meaning ? (
                <PersonRow key={p.id} person={p}>
                  <MatchLabel similarity={(p as MeaningCard).similarity} />
                </PersonRow>
              ) : (
                <PersonRow key={p.id} person={p} />
              ),
            )}
          </div>
        ) : (
          <div className="p-10 text-center">
            <Icon name="search" size={32} className="mx-auto text-muted" />
            <p className="mt-2 font-bold text-heading">No one matches these filters</p>
            <p className="text-sm text-muted">
              {meaning ? "Try describing it in other words, or remove some filters." : "Try fewer filters or a shorter keyword."}
            </p>
          </div>
        )}
        {pages > 1 && (
          <nav className="flex items-center justify-between border-t border-line p-4 text-sm" aria-label="Pages">
            {page > 1 ? <Link href={hrefFor(page - 1)} className="btn-outline">← Previous</Link> : <span />}
            <span className="text-muted">
              Page {page} of {pages}
            </span>
            {page < pages ? <Link href={hrefFor(page + 1)} className="btn-outline">Next →</Link> : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function ModeOption({ value, label, checked }: { value: string; label: string; checked: boolean }) {
  return (
    <label className="cursor-pointer rounded-md px-2 py-1 text-center has-[:checked]:bg-brand-fill has-[:checked]:font-semibold has-[:checked]:text-white">
      <input type="radio" name="mode" value={value} defaultChecked={checked} className="sr-only" />
      {label}
    </label>
  );
}

/** A plain-words label for how close a result is (cosine similarity of the two texts). */
function MatchLabel({ similarity }: { similarity: number }) {
  const label = similarity >= 0.5 ? "Very close match" : similarity >= 0.38 ? "Close match" : "Related";
  return (
    <p className="mt-1 text-xs font-semibold text-brand" title={`Similarity ${similarity.toFixed(2)}`}>
      {label}
    </p>
  );
}
