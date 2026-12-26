import { generateRecoveryReply, speechToText, textToSpeech } from "@/lib/sarvam";
import { authorize } from "@/lib/auth";
import type { AbandonedCart, TranscriptMessage } from "@/lib/types";

export const maxDuration = 240;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxAudioBytes = 3 * 1024 * 1024;
const maxRequestBytes = 4_000_000;

function isHistory(value: unknown): value is TranscriptMessage[] {
  return Array.isArray(value) && value.length <= 60 && value.every(
    (item: unknown) =>
      typeof item === "object" && item !== null &&
      "role" in item && (item.role === "user" || item.role === "assistant") &&
      "text" in item && typeof item.text === "string" && item.text.length <= 2500,
  );
}

export async function POST(request: Request) {
  let auth;
  try {
    auth = await authorize(request);
  } catch (error) {
    console.error("Could not verify dashboard access:", error);
    return Response.json({ error: "Could not verify dashboard access." }, { status: 503 });
  }
  if ("error" in auth) return Response.json({ error: auth.error }, { status: auth.status });

  if (Number(request.headers.get("content-length")) > maxRequestBytes) {
    return Response.json({ error: "Recording is too large. Please record a shorter response." }, { status: 413 });
  }

  let cartId: unknown;
  let callId: unknown;
  let history: unknown;
  let userText: unknown;
  let audio: FormDataEntryValue | null = null;
  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      cartId = form.get("cartId");
      callId = form.get("callId");
      history = JSON.parse(String(form.get("history") ?? "[]"));
      userText = form.get("userText");
      audio = form.get("audio");
    } else {
      const body: unknown = await request.json();
      if (typeof body !== "object" || body === null) throw new Error("Invalid body");
      const fields = body as Record<string, unknown>;
      ({ cartId, callId, history, userText } = fields);
    }
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (audio instanceof File && audio.size > maxAudioBytes) {
    return Response.json({ error: "Recording is too large. Please record a shorter response." }, { status: 413 });
  }

  if (
    typeof cartId !== "string" || !uuid.test(cartId) ||
    (callId != null && (typeof callId !== "string" || !uuid.test(callId))) ||
    !isHistory(history) ||
    (userText != null && (typeof userText !== "string" || userText.length > 2500)) ||
    (audio !== null && (!(audio instanceof File) || audio.size === 0)) ||
    (audio !== null && typeof userText === "string" && userText.trim().length > 0) ||
    (history.length > 0 && !callId) ||
    (callId && !audio && (typeof userText !== "string" || !userText.trim()))
  ) {
    return Response.json({ error: "Invalid cart, call, history, or message." }, { status: 400 });
  }

  try {
    const supabase = auth.supabase;
    const { data: permitted, error: limitError } = await supabase.rpc("consume_recovery_rate_limit");
    if (limitError) {
      console.error("Could not check call rate limit:", limitError.message);
      return Response.json({ error: "Could not check the call rate limit." }, { status: 503 });
    }
    if (permitted !== true) {
      return Response.json({ error: "Too many call requests. Please try again in a minute." }, { status: 429 });
    }
    const { data, error: cartError } = await supabase
      .from("abandoned_carts")
      .select("*")
      .eq("id", cartId)
      .maybeSingle();
    if (cartError) {
      console.error("Could not load cart:", cartError.message);
      return Response.json({ error: "Could not load the cart." }, { status: 500 });
    }
    if (!data) return Response.json({ error: "Cart not found." }, { status: 404 });
    const cart: AbandonedCart = data;

    if (callId) {
      const { data: call, error: callError } = await supabase
        .from("recovery_calls")
        .select("id")
        .eq("id", callId)
        .eq("cart_id", cartId)
        .maybeSingle();
      if (callError) {
        console.error("Could not load call:", callError.message);
        return Response.json({ error: "Could not load the call." }, { status: 500 });
      }
      if (!call) return Response.json({ error: "Call not found for this cart." }, { status: 404 });
    }

    const spokenText = audio instanceof File
      ? await speechToText(audio, cart.preferred_language)
      : typeof userText === "string" ? userText.trim() : "";
    if (spokenText.length > 2500) {
      return Response.json({ error: "Your transcribed response is too long. Please try a shorter response." }, { status: 400 });
    }
    const reply = await generateRecoveryReply(cart, history, spokenText || undefined);
    const audioBase64 = await textToSpeech(reply.reply_text, cart.preferred_language);
    const transcript: TranscriptMessage[] = [
      ...history,
      ...(spokenText ? [{ role: "user" as const, text: spokenText }] : []),
      { role: "assistant", text: reply.reply_text },
    ];
    const outcome = cart.status === "recovered" ? "recovered" : reply.outcome;
    const { data: savedCallId, error: saveError } = await supabase.rpc("save_recovery_turn", {
      p_cart_id: cartId,
      p_call_id: callId || null,
      p_transcript: transcript,
      p_outcome: outcome,
      p_summary: reply.summary,
      p_discount_offered: reply.discount_offered,
    });
    if (saveError) {
      console.error("Could not save call:", saveError.message);
      return Response.json({ error: "Could not save the call." }, { status: 500 });
    }
    return Response.json({
      callId: savedCallId,
      replyText: reply.reply_text,
      userText: spokenText,
      audioBase64,
      outcome,
      discountOffered: reply.discount_offered,
    });
  } catch (error) {
    console.error("Could not complete call turn:", error);
    const message = error instanceof Error ? error.message : "Could not complete the call turn.";
    return Response.json({ error: message }, { status: 502 });
  }
}
