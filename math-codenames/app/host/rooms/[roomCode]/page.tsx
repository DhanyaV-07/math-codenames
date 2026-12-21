import { Suspense } from "react";
import HostRoomMonitorClient from "@/components/host/HostRoomMonitorClient";

export default function HostRoomMonitorPage() {
  return (
    <Suspense
      fallback={
        <main className="flex-1 flex items-center justify-center p-6 text-slate-300 font-mono-code text-sm">
          Loading room monitor...
        </main>
      }
    >
      <HostRoomMonitorClient />
    </Suspense>
  );
}