import { getSupabase } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { data, error } = await getSupabase()
      .from("abandoned_carts")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      console.error("Could not load carts:", error.message);
      return Response.json({ error: "Could not load carts from Supabase." }, { status: 500 });
    }
    return Response.json({ carts: data });
  } catch (error) {
    console.error("Could not load carts:", error);
    return Response.json({ error: "Could not load carts. Check the server configuration." }, { status: 500 });
  }
}
