"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** "+ Nytt lokale": just opens the editor for a new name — nothing is stored until saved. */
export function NewVenueForm({ organizations }: { organizations: { id: string; name: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [org, setOrg] = useState(organizations[0]?.id ?? "");
  return (
    <form
      className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-[color:var(--outline)]/50 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const n = name.trim();
        if (!n || !org) return;
        router.push(`/admin/venues/edit?org=${encodeURIComponent(org)}&name=${encodeURIComponent(n)}`);
      }}
    >
      <label className="min-w-48 flex-1 text-sm">
        Nytt lokale
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="F.eks. XO Drammen" maxLength={200} className="mt-1" />
      </label>
      {organizations.length > 1 ? (
        <label className="text-sm">
          Organisasjon
          <select value={org} onChange={(e) => setOrg(e.target.value)} className="mt-1 h-10 rounded-md border border-[color:var(--outline)]/50 bg-[color:var(--surface-high)] px-2">
            {organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <Button type="submit" disabled={!name.trim()}>
        + Lag bordkart
      </Button>
      <p className="w-full text-xs text-[color:var(--muted)]">Bruk samme navn som «Sted» på arrangementet, så kobles det automatisk.</p>
    </form>
  );
}
