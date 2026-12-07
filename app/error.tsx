"use client"; // Error boundaries must be Client Components

import Link from "next/link";
import { useEffect } from "react";
import { EmptyState, ui } from "@/components/ui";

/** Shown when a page crashes (e.g. the database is unreachable), instead of a blank screen. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className={`${ui.card} w-full max-w-md`}>
        <EmptyState icon="🌊" title="Something went wrong">
          The page couldn&apos;t load. Check your connection and try again.
        </EmptyState>
        <div className="mt-5 flex justify-center gap-3">
          <button onClick={() => retry()} className={ui.btnPrimary}>
            Try again
          </button>
          <Link href="/" className={`${ui.btnPrimary} pixel-btn-soft pixel-focus`}>
            Go home
          </Link>
        </div>
      </div>
    </main>
  );
}
