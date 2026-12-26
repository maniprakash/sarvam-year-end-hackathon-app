import { authorize } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const auth = await authorize(request);
    if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
    const { data, error } = await auth.supabase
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
