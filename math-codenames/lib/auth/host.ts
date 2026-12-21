import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface AuthenticatedHost {
  userId: string;
  email: string;
  displayName: string;
}

export async function getAuthenticatedHost(): Promise<
  | { status: "ok"; host: AuthenticatedHost }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { status: "unauthenticated" };
  }

  const admin = createSupabaseAdminClient();
  const { data: hostRow, error: hostError } = await admin
    .from("hosts")
    .select("user_id, email, display_name, is_active")
    .eq("user_id", user.id)
    .maybeSingle();

  if (hostError || !hostRow || !hostRow.is_active) {
    return { status: "forbidden" };
  }

  return {
    status: "ok",
    host: {
      userId: hostRow.user_id,
      email: hostRow.email,
      displayName: hostRow.display_name,
    },
  };
}

export async function requireActiveHost(): Promise<
  | { host: AuthenticatedHost; response?: never }
  | { host?: never; response: NextResponse }
> {
  const result = await getAuthenticatedHost();

  if (result.status === "unauthenticated") {
    return {
      response: NextResponse.json(
        { error: "Host authentication required." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  if (result.status === "forbidden") {
    return {
      response: NextResponse.json(
        { error: "This account is not authorized as an active Codenames host." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      ),
    };
  }

  return { host: result.host };
}