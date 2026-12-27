import { authorize } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await authorize(request);
    if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
    const [{ data, error }, { data: analytics, error: analyticsError }] = await Promise.all([
      auth.supabase.from("abandoned_carts").select("*").order("created_at", { ascending: false }),
      auth.supabase.rpc("recovery_analytics"),
    ]);
    if (error) {
      console.error("Could not load carts:", error.message);
      return Response.json({ error: "Could not load carts from Supabase." }, { status: 500 });
    }
    if (analyticsError) {
      console.error("Could not load recovery analytics:", analyticsError.message);
      return Response.json({ error: "Could not load recovery analytics from Supabase." }, { status: 500 });
    }
    return Response.json({ carts: data, analytics });
  } catch (error) {
    console.error("Could not load carts:", error);
    return Response.json({ error: "Could not load carts. Check the server configuration." }, { status: 500 });
  }
}
