import type { Metadata } from "next";

export const metadata: Metadata = { title: "Bord & deltakere", robots: { index: false } };

/** Bare-bones shell for bar / runner staff — no admin chrome. */
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-[color:var(--background)] text-foreground">{children}</div>;
}
