import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { RESOURCE_CATEGORIES } from "@/lib/constants";
import { ResourceForm } from "./form";

export const metadata: Metadata = { title: "Share a resource" };

export default function NewResourcePage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        icon="upload"
        title="Share a resource"
        subtitle="A link or a file (PDF, Word, PowerPoint, Excel, image or text, up to 10 MB)."
        action={
          <Link href="/resources" className="btn-outline">
            Cancel
          </Link>
        }
      />
      <section className="card p-5 sm:p-6">
        <ResourceForm categories={RESOURCE_CATEGORIES} />
      </section>
    </div>
  );
}
