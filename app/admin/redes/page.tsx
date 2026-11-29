import { requireAdmin } from "@/lib/admin/session";
import { canApprove, todayOverview } from "@/lib/social/queries";
import { dryRun } from "@/lib/social/store";
import { TodayView } from "./_components/views";

export const dynamic = "force-dynamic";

export default async function RedesHoy() {
  const admin = await requireAdmin();
  const [o, can] = await Promise.all([todayOverview(), canApprove(admin)]);
  return <TodayView date={o.date} today={o.today} pending={o.pending} errors={o.errors} nextUp={o.nextUp} dry={dryRun()} canApprove={can} />;
}
