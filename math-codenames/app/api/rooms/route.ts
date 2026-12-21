import { NextResponse } from "next/server";
import { requireActiveHost } from "@/lib/auth/host";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  generateBoardAndPermutations,
  type DbMathTerm,
} from "@/lib/board/generator";
import { listHostDashboardData } from "@/lib/rooms/queries";
import { broadcastRoomChanged } from "@/lib/realtime/broadcast";
import { createRoomSchema, mapRpcError } from "@/lib/validation/schemas";

export async function GET() {
  const auth = await requireActiveHost();
  if (auth.response) return auth.response;

  try {
    const data = await listHostDashboardData(auth.host.userId);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("GET /api/rooms failed:", err);
    return NextResponse.json(
      { error: "Failed to load host dashboard data." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(request: Request) {
  const auth = await requireActiveHost();
  if (auth.response) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = createRoomSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: parsed.error.issues[0]?.message ?? "Invalid room creation input.",
        fieldErrors: parsed.error.issues.map((issue) => ({
          field: String(issue.path[0] ?? ""),
          message: issue.message,
        })),
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { roomCode, redTeamName, blueTeamName, selectedDeck } = parsed.data;
  const admin = createSupabaseAdminClient();

  let termsQuery = admin
    .from("math_terms")
    .select("id, deck_code, word, definition, is_ambiguous");

  if (selectedDeck !== "random") {
    termsQuery = termsQuery.eq("deck_code", selectedDeck);
  }

  const { data: termsData, error: termsError } = await termsQuery;
  if (termsError || !termsData) {
    console.error("Failed to fetch math_terms:", termsError);
    return NextResponse.json(
      { error: "Unable to load mathematical word deck from database." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  let board: ReturnType<typeof generateBoardAndPermutations>;
  try {
    board = generateBoardAndPermutations(termsData as DbMathTerm[]);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Selected deck cannot provide 25 unique terms.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { data: rpcResult, error: rpcError } = await admin.rpc(
    "create_room_tx",
    {
      p_host_id: auth.host.userId,
      p_room_code: roomCode,
      p_red_team_name: redTeamName,
      p_blue_team_name: blueTeamName,
      p_selected_deck: selectedDeck,
      p_cards: board.cards,
      p_permutations: board.permutations,
    }
  );

  if (rpcError) {
    const mapped = mapRpcError(rpcError.message);
    return NextResponse.json(
      { error: mapped.message },
      { status: mapped.status, headers: { "Cache-Control": "no-store" } }
    );
  }

  const created = rpcResult as { room_id?: string; room_code?: string };
  if (created?.room_id && created?.room_code) {
    await broadcastRoomChanged({
      roomId: created.room_id,
      hostId: auth.host.userId,
      roomCode: created.room_code,
      reason: "room_created",
    });
  }

  return NextResponse.json(
    { room: rpcResult },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}