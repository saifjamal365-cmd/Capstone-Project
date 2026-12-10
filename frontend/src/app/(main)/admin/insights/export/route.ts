// Admin CSV download of the career insights: totals only, never individual people.
import { requireAdmin } from "@/lib/auth";
import { getInsights, insightRows } from "@/lib/insights";

const cell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export async function GET() {
  await requireAdmin();
  const insights = await getInsights("admin");
  if (!insights) return new Response("Career insights have not been worked out yet.", { status: 404 });
  const csv = insightRows(insights.data).map((r) => r.map(cell).join(",")).join("\n");
  const day = insights.at.slice(0, 10);
  return new Response("﻿" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="htu-nextstep-career-insights-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
