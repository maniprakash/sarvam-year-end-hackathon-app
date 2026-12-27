import { authorize } from "@/lib/auth";

export const dynamic = "force-dynamic";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request) {
  try {
    const auth = await authorize(request);
    if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
    const cartId = new URL(request.url).searchParams.get("cartId");
    if (!cartId || !uuid.test(cartId)) return Response.json({ error: "Invalid cart." }, { status: 400 });
    const { data, error } = await auth.supabase.from("recovery_calls")
      .select("id,completed_at,intent_tag,summary,discount_offered,transcript")
      .eq("cart_id", cartId).not("completed_at", "is", null)
      .order("completed_at", { ascending: false }).order("id", { ascending: false }).limit(50);
    if (error) {
      console.error("Could not load call history:", error.message);
      return Response.json({ error: "Could not load call history. Please try again." }, { status: 500 });
    }
    return Response.json({ calls: data });
  } catch (error) {
    console.error("Could not load call history:", error);
    return Response.json({ error: "Could not load call history. Please try again." }, { status: 500 });
  }
}
