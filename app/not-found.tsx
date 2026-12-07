import Link from "next/link";
import { EmptyState, ui } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className={`${ui.card} w-full max-w-md`}>
        <EmptyState icon="🐟" title="This page swam away">
          It doesn&apos;t exist, or the link is wrong.
        </EmptyState>
        <p className="mt-5 text-center">
          <Link href="/" className={`${ui.btnPrimary} pixel-focus`}>
            Go home
          </Link>
        </p>
      </div>
    </main>
  );
}
