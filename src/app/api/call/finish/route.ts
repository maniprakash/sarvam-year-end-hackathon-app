import { authorize } from "@/lib/auth";
import { finishCall } from "@/lib/finish-call";
import { isVoiceLanguage } from "@/lib/languages";

export const maxDuration = 90;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  try {
    const auth = await authorize(request);
    if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "Invalid request body." }, { status: 400 });
    }
    if (typeof body !== "object" || body === null ||
        !("cartId" in body) || typeof body.cartId !== "string" || !uuid.test(body.cartId) ||
        !("callId" in body) || typeof body.callId !== "string" || !uuid.test(body.callId) ||
        !("languageCode" in body) || typeof body.languageCode !== "string" || !isVoiceLanguage(body.languageCode)) {
      return Response.json({ error: "Invalid call details." }, { status: 400 });
    }
    const { data: permitted, error: limitError } = await auth.supabase.rpc("consume_recovery_rate_limit");
    if (limitError) {
      console.error("Could not check call rate limit:", limitError.message);
      return Response.json({ error: "Could not check the call rate limit." }, { status: 503 });
    }
    if (permitted !== true) return Response.json({ error: "Too many call requests. Please try again in a minute." }, { status: 429 });
    const result = await finishCall(auth.supabase, body.cartId, body.callId, body.languageCode);
    return Response.json(result);
  } catch (error) {
    console.error("Could not finish call:", error);
    return Response.json({ error: "Could not finish the call. Please try again." }, { status: 500 });
  }
}
