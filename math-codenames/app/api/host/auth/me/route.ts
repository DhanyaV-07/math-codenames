import { NextResponse } from "next/server";
import { getAuthenticatedHost } from "@/lib/auth/host";

export async function GET() {
  const result = await getAuthenticatedHost();

  if (result.status !== "ok") {
    return NextResponse.json(
      { authenticated: false, host: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { authenticated: true, host: result.host },
    { headers: { "Cache-Control": "no-store" } }
  );
}