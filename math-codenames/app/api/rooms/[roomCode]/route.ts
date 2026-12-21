import { NextResponse } from "next/server";
import { requireActiveHost } from "@/lib/auth/host";
import { getHostRoomDetail } from "@/lib/rooms/queries";
import { roomCodeParamSchema } from "@/lib/validation/schemas";

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomCode: string }> }
) {
  const auth = await requireActiveHost();
  if (auth.response) return auth.response;

  const { roomCode: rawCode } = await context.params;
  const parsedCode = roomCodeParamSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    return NextResponse.json(
      { error: parsedCode.error.issues[0]?.message ?? "Invalid room code." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const room = await getHostRoomDetail(auth.host.userId, parsedCode.data);
    if (!room) {
      return NextResponse.json(
        { error: "Room not found or belongs to another host." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { room },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("GET /api/rooms/[roomCode] failed:", err);
    return NextResponse.json(
      { error: "Failed to load room details." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}