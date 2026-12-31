import Link from "next/link";

export function StaffHeader({ email, eventName, adminHref, backLabel = "← Admin" }: { email: string; eventName?: string; adminHref?: string; backLabel?: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-[color:var(--outline)]/30 bg-[color:var(--background)]/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <Link href="/staff" className="text-xs font-semibold tracking-[0.14em] text-[color:var(--muted)] uppercase">
            Ticketly · Bar / runner
          </Link>
          {eventName ? <div className="truncate font-semibold">{eventName}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-3 text-sm">
          {adminHref ? (
            <Link href={adminHref} className="rounded-md border border-[color:var(--outline)]/50 px-2.5 py-1 text-foreground hover:border-[color:var(--accent-3)]">
              {backLabel}
            </Link>
          ) : null}
          <span className="hidden text-[color:var(--muted)] sm:inline">{email}</span>
          <form
            action={async () => {
              "use server";
              const { signOut } = await import("@/lib/auth");
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className="text-[color:var(--accent)] hover:underline">
              Logg ut
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
