import { NextResponse } from "next/server";
import { getActiveParticipantSession } from "@/lib/auth/participant";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { heartbeatSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  const session = await getActiveParticipantSession();
  if (!session) {
    return NextResponse.json(
      { error: "Participant session required." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown = {};
  const text = await request.text();
  if (text.trim().length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON payload." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
  }

  const parsed = heartbeatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid heartbeat payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("participant_sessions")
    .update({
      connection_status: parsed.data.status,
      last_seen_at: new Date().toISOString(),
    })
    .eq("id", session.sessionId)
    .eq("session_status", "active");

  if (error) {
    console.error("Heartbeat update failed:", error);
    return NextResponse.json(
      { error: "Failed to update connection status." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { ok: true, status: parsed.data.status },
    { headers: { "Cache-Control": "no-store" } }
  );
}