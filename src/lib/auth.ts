import "server-only";

import { getSupabase } from "./supabase";

export async function authorize(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return { error: "Please sign in.", status: 401 } as const;

  const supabase = getSupabase(token);
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user || user.is_anonymous) {
    return { error: "Your session has expired. Please sign in again.", status: 401 } as const;
  }
  const { data: allowed, error: accessError } = await supabase
    .from("authorized_users")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (accessError) {
    console.error("Could not check dashboard access:", accessError.message);
    return { error: "Could not verify dashboard access.", status: 503 } as const;
  }
  if (!allowed) return { error: "This account is not authorized to access the dashboard.", status: 403 } as const;
  return { supabase } as const;
}
