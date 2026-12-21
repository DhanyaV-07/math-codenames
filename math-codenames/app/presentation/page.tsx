import { Suspense } from "react";
import PresentationBoardClient from "@/components/presentation/PresentationBoardClient";

export default function PresentationPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
          Loading stage display...
        </main>
      }
    >
      <PresentationBoardClient />
    </Suspense>
  );
}