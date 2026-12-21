import { Suspense } from "react";
import ParticipantJoinForm from "@/components/participant/ParticipantJoinForm";

export default function PublicJoinPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
          Loading Math Codenames...
        </main>
      }
    >
      <ParticipantJoinForm />
    </Suspense>
  );
}