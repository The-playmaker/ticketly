"use client";

import { useEffect } from "react";

export function PrintButton({ auto = false }: { auto?: boolean }) {
  useEffect(() => {
    if (!auto) return;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [auto]);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-md bg-black px-4 py-2 text-sm font-semibold text-white"
    >
      Skriv ut
    </button>
  );
}
