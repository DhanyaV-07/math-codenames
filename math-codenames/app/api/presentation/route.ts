import { NextResponse } from "next/server";
import { getPresentationSnapshot } from "@/lib/rooms/presentation";
import { roomCodeParamSchema } from "@/lib/validation/schemas";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawRoom = url.searchParams.get("room");
  let filterCode: string | null = null;

  if (rawRoom && rawRoom.trim().length > 0) {
    const parsed = roomCodeParamSchema.safeParse(rawRoom);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid room filter code." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    filterCode = parsed.data;
  }

  try {
    const snapshot = await getPresentationSnapshot(filterCode);
    return NextResponse.json(snapshot, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/presentation failed:", err);
    return NextResponse.json(
      { error: "Unable to load presentation snapshot." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}