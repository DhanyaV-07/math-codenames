import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { hostLoginSchema } from "@/lib/validation/schemas";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsed = hostLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid credentials format." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return NextResponse.json(
      { error: "Invalid email or password." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Strictly require an active row inside codenames.hosts (isolates from math-kbc auth users)
  const admin = createSupabaseAdminClient();
  const { data: hostRow, error: hostError } = await admin
    .from("hosts")
    .select("user_id, email, display_name, is_active")
    .eq("user_id", data.user.id)
    .maybeSingle();

  if (hostError || !hostRow || !hostRow.is_active) {
    await supabase.auth.signOut();
    return NextResponse.json(
      { error: "This account is not authorized as an active Codenames host." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    {
      host: {
        userId: hostRow.user_id,
        email: hostRow.email,
        displayName: hostRow.display_name,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}