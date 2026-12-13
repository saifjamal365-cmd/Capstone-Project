import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { Icon, Logo, type IconName } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";

export const metadata: Metadata = {
  title: "Welcome",
  description: "HTU NEXTSTEP: one place where HTU students, interns and graduates connect, find mentors and grow.",
};

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  {
    icon: "handshake",
    title: "Mentors who took the same path",
    text: "Smart suggestions match you with HTU graduates who work in the roles you are aiming for.",
  },
  {
    icon: "help",
    title: "Questions & answers",
    text: "Ask about internships, courses and careers. Answers stay for the next student.",
  },
  {
    icon: "mic",
    title: "Interview Coach",
    text: "Practise a job interview by talking with an AI coach and get a report on what to improve.",
  },
  {
    icon: "chart",
    title: "Career insights",
    text: "See where HTU graduates work and which skills each role really needs.",
  },
];

/** Animation helpers: --d is a start delay (hero), --i an item's place in a list (scroll reveals). See globals.css. */
const delay = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;
const order = (i: number) => ({ "--i": i }) as CSSProperties;

const JOURNEY = [
  { stage: "Student", text: "Build your profile, ask questions, find a mentor." },
  { stage: "Intern", text: "Share what you learn and get ready for your first job." },
  { stage: "Graduate", text: "Keep the same profile and help the next students." },
];

/** The public front door, shown at the main address (/) to anyone not signed in (see proxy.ts). Signed-in people get their feed there. */
export default function WelcomePage() {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <header className="flex items-center justify-between gap-4 border-t-4 border-b border-t-brand border-b-line px-6 py-3">
        <Logo compact />
        <nav className="flex items-center gap-2" aria-label="Account">
          <Link href="/login" className="btn-ghost">
            Sign in
          </Link>
          <Link href="/signup" className="btn-primary">
            Join now
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden bg-brand-fill text-white">
          {/* dotted pattern, a nod to the perforated facade of the HTU building (same as the sign-in pages) */}
          <div
            aria-hidden="true"
            className="w-drift absolute inset-0 opacity-20"
            style={{ backgroundImage: "radial-gradient(circle, #fff 1.4px, transparent 1.6px)", backgroundSize: "22px 22px" }}
          />
          {/* a soft light that moves slowly behind the text */}
          <div
            aria-hidden="true"
            className="w-glow pointer-events-none absolute -top-32 -right-24 h-[28rem] w-[28rem] rounded-full bg-white/40 blur-3xl"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#8f1820] via-transparent to-transparent" />
          <div className="relative mx-auto flex max-w-5xl flex-col gap-10 px-6 py-16 md:flex-row md:items-center md:py-20">
            <div className="flex-1">
              <p style={delay(0)} className="w-rise mb-4 inline-block bg-white px-3 py-1 text-sm font-bold text-brand-fill">
                One HTU journey: student → intern → graduate
              </p>
              <h1 style={delay(120)} className="w-rise max-w-xl text-4xl leading-tight font-semibold sm:text-5xl">
                Your next step starts with the people who took it.
              </h1>
              <p style={delay(260)} className="w-rise mt-5 max-w-lg text-lg text-white/90">
                HTU NEXTSTEP connects Al Hussein Technical University students, interns and graduates in one place, with
                one profile that grows with you from first year to first job.
              </p>
              <div style={delay(400)} className="w-rise mt-8 flex flex-wrap gap-3">
                <Link href="/signup" className="btn bg-white px-6 py-3 text-base text-brand-fill hover:bg-white/90">
                  Create your profile <Icon name="chevron" size={16} className="w-arrow" />
                </Link>
                <Link href="/login" className="btn border border-white px-6 py-3 text-base text-white hover:bg-white/10">
                  I already have an account
                </Link>
              </div>
            </div>
            <Image
              src="/htu-logo-white.png"
              alt="Al Hussein Technical University"
              width={250}
              height={165}
              priority
              className="w-float hidden h-36 w-auto self-center md:block"
            />
          </div>
        </section>

        <section className="mx-auto max-w-5xl px-6 py-14" aria-labelledby="what-you-can-do">
          <h2 id="what-you-can-do" className="w-reveal text-2xl font-bold text-heading">
            What you can do here
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FEATURES.map((f, i) => (
              <li key={f.title} style={order(i)} className="w-reveal w-card card p-5">
                <Icon name={f.icon} size={26} className="w-icon text-brand" />
                <h3 className="mt-3 font-bold text-heading">{f.title}</h3>
                <p className="mt-1 text-sm text-muted">{f.text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="border-t border-line bg-surface-2" aria-labelledby="journey">
          <div className="mx-auto max-w-5xl px-6 py-14">
            <h2 id="journey" className="w-reveal text-2xl font-bold text-heading">
              One profile for your whole journey
            </h2>
            <ol className="relative mt-6 grid gap-4 md:grid-cols-3">
              {/* the path from step 1 to step 3, drawn as you scroll (from the first circle's centre to the last's) */}
              <span
                aria-hidden="true"
                className="w-line absolute top-5 left-5 hidden h-0.5 w-[calc(66.667%+10.667px)] bg-brand-fill/30 md:block"
              />
              {JOURNEY.map((j, i) => (
                <li key={j.stage} style={order(i)} className="w-reveal relative flex gap-4 md:flex-col md:gap-3">
                  <span style={order(i)} className="w-step-num flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-fill font-bold text-white">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-bold text-heading">{j.stage}</p>
                    <p className="text-sm text-muted">{j.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <Link href="/signup" className="btn-primary mt-10 px-6 py-3 text-base">
              Join HTU NEXTSTEP <Icon name="chevron" size={16} className="w-arrow" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-6 py-4">
        <p className="text-xs text-muted">Al Hussein Technical University · Student capstone project</p>
        <ThemeSwitch className="w-56" />
      </footer>
    </div>
  );
}
