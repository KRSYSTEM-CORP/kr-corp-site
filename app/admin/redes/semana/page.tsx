import { requireAdmin } from "@/lib/admin/session";
import { canApprove, weekPosts } from "@/lib/social/queries";
import { KINDS, STATUSES } from "@/lib/social/status";
import { weekStartOf } from "@/lib/social/time";
import { WeekView } from "../_components/views";

export const dynamic = "force-dynamic";

export default async function RedesSemana({ searchParams }: { searchParams: Promise<{ w?: string; estado?: string; tipo?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const monday = sp.w && /^\d{4}-\d{2}-\d{2}$/.test(sp.w) ? weekStartOf(new Date(`${sp.w}T16:00:00Z`)) : weekStartOf(new Date());
  const status = (STATUSES as readonly string[]).includes(sp.estado ?? "") ? sp.estado : undefined;
  const kind = (KINDS as readonly string[]).includes(sp.tipo ?? "") ? sp.tipo : undefined;
  const [posts, all, can] = await Promise.all([weekPosts(monday, { status, kind }), weekPosts(monday, {}), canApprove(admin)]);
  const pendingCount = all.filter((p) => p.status === "PENDIENTE").length;
  return <WeekView monday={monday} posts={posts} status={status} kind={kind} pendingCount={pendingCount} canApprove={can} />;
}
