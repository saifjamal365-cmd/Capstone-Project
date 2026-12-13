import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/icons";
import { ThemeSwitch } from "@/components/theme-switch";

// Sign-in pages: form on the left, HTU NEXTSTEP story on the right (HTU style).
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface lg:flex-row">
      <div className="flex flex-1 flex-col px-6 py-8 sm:px-12">
        <Link href="/" aria-label="HTU NEXTSTEP: about the platform" className="self-start">
          <Logo />
        </Link>
        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">{children}</div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-muted">Al Hussein Technical University · Student capstone project</p>
          <ThemeSwitch className="w-56" />
        </div>
      </div>

      <aside className="relative hidden flex-1 overflow-hidden bg-brand-fill text-white lg:flex lg:flex-col lg:justify-end">
        {/* dotted pattern, a nod to the perforated facade of the HTU building */}
        <div
          aria-hidden="true"
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage: "radial-gradient(circle, #fff 1.4px, transparent 1.6px)",
            backgroundSize: "22px 22px",
          }}
        />
        <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-[#8f1820] via-transparent to-transparent" />
        <Image
          src="/htu-logo-white.png"
          alt="Al Hussein Technical University"
          width={250}
          height={165}
          className="absolute top-12 left-12 h-24 w-auto xl:left-16"
        />
        <div className="relative p-12 xl:p-16">
          <p className="mb-4 inline-block bg-white px-3 py-1 text-sm font-bold text-brand-fill">One HTU journey: student → intern → graduate</p>
          <h2 className="max-w-md text-5xl leading-tight font-semibold">Your next step starts with the people who took it.</h2>
          <ul className="mt-8 space-y-3 text-lg text-white/90">
            <li>One profile that grows with you, from first year to first job.</li>
            <li>Mentors from HTU who work where you want to work.</li>
            <li>Real answers about internships, courses and careers.</li>
          </ul>
        </div>
      </aside>
    </div>
  );
}
