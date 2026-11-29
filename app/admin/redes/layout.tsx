import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/session";
import { BottomNav } from "./_components/BottomNav";

export const metadata: Metadata = {
  title: "Redes — KR System",
  robots: { index: false, follow: false },
  manifest: "/admin/redes/manifest.webmanifest",
  appleWebApp: { capable: true, title: "KR Redes", statusBarStyle: "black-translucent" },
};
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
  viewportFit: "cover",
};

export default async function RedesLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-zinc-50/95 pt-[env(safe-area-inset-top)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        <div className="mx-auto flex min-h-14 max-w-xl items-center justify-between px-4">
          <div>
            <p className="text-base font-bold leading-tight">Redes · @krpos_</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">{admin.name}</p>
          </div>
          <Link href="/admin" className="flex min-h-12 items-center px-2 text-sm font-semibold text-zinc-700 dark:text-zinc-300">Panel</Link>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-28 pt-2">{children}</main>
      <BottomNav />
    </div>
  );
}
