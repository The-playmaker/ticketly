"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toUserFacingError } from "@/lib/user-facing-error";

export function TicketHolderNameEditor({
  orderNumber,
  publicId,
  holderName,
  editable,
}: {
  orderNumber: string;
  publicId: string;
  holderName: string | null;
  editable: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(holderName ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium text-foreground">{holderName ?? "—"}</span>
        {editable ? (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="shrink-0 text-xs text-[color:var(--accent)] underline-offset-2 hover:underline"
          >
            Endre
          </button>
        ) : null}
      </span>
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/orders/${encodeURIComponent(orderNumber)}/tickets/${encodeURIComponent(publicId)}/holder`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(toUserFacingError(data, "Kunne ikke lagre navnet"));
        return;
      }
      setEditing(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="flex w-full flex-wrap items-center gap-2">
      <Input
        autoFocus
        value={name}
        maxLength={100}
        onChange={(e) => setName(e.target.value)}
        aria-label={`Navn på billett ${publicId}`}
        className="h-8 min-h-8 min-w-0 flex-1"
      />
      <Button type="submit" size="sm" disabled={busy || !name.trim()}>
        Lagre
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => {
          setEditing(false);
          setName(holderName ?? "");
          setError(null);
        }}
      >
        Avbryt
      </Button>
      {error ? <p className="w-full text-xs text-red-400">{error}</p> : null}
    </form>
  );
}
