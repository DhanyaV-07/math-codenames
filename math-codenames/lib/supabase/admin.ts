import { createClient } from "@supabase/supabase-js";

function buildAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  return createClient(url, serviceRoleKey, {
    db: {
      schema: "codenames" as const,
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

let adminClient: ReturnType<typeof buildAdminClient> | null = null;

export function createSupabaseAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "SECURITY VIOLATION: createSupabaseAdminClient() must never run in browser code."
    );
  }

  if (!adminClient) {
    adminClient = buildAdminClient();
  }

  return adminClient;
}