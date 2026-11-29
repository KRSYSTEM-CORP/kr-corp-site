import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/session";
import { canApprove, postDetail } from "@/lib/social/queries";
import { DetailView } from "../../_components/views";

export const dynamic = "force-dynamic";

export default async function PiezaPage({ params }: { params: Promise<{ id: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const [post, can] = await Promise.all([postDetail(id), canApprove(admin)]);
  if (!post) notFound();
  return <DetailView post={post} canApprove={can} />;
}
