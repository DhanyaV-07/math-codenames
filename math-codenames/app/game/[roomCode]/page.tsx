import { Suspense } from "react";
import GameRoomGateClient from "@/components/participant/GameRoomGateClient";

export default function GameRoomPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
          Entering game room...
        </main>
      }
    >
      <GameRoomGateClient />
    </Suspense>
  );
}