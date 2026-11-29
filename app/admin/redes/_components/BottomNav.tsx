"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/admin/redes", label: "Hoy", icon: "◉" },
  { href: "/admin/redes/semana", label: "Semana", icon: "▤" },
  { href: "/admin/redes/conexion", label: "Conexión", icon: "⚙" },
];

export function BottomNav() {
  const path = usePathname();
  return (
    <nav aria-label="Redes" className="fixed inset-x-0 bottom-0 z-40 border-t border-zinc-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
      <ul className="mx-auto grid max-w-xl grid-cols-3">
        {ITEMS.map((i) => {
          const active = i.href === "/admin/redes" ? path === i.href : path.startsWith(i.href);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={active ? "page" : undefined} className={`flex min-h-14 flex-col items-center justify-center text-xs font-semibold ${active ? "text-[#c80000] dark:text-red-400" : "text-zinc-600 dark:text-zinc-400"}`}>
                <span aria-hidden="true" className="text-lg leading-none">{i.icon}</span>
                {i.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
