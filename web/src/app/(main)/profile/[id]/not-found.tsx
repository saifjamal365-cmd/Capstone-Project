import Link from "next/link";

export default function ProfileNotFound() {
  return (
    <div className="card mx-auto max-w-md p-8 text-center">
      <p className="text-lg font-bold text-heading">This profile is not available</p>
      <p className="mt-1 text-sm text-muted">It may have been removed or the link is wrong.</p>
      <Link href="/people" className="btn-primary mt-4">
        Search people
      </Link>
    </div>
  );
}
