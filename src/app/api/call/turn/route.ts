import { generateRecoveryReply, speechToText, textToSpeech, translateText } from "@/lib/sarvam";
import { authorize } from "@/lib/auth";
import { finishCall } from "@/lib/finish-call";
import { isVoiceLanguage, languages } from "@/lib/languages";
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
  let languageCode: unknown;
  let audio: FormDataEntryValue | null = null;
  try {
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      const form = await request.formData();
      cartId = form.get("cartId");
      callId = form.get("callId");
      history = JSON.parse(String(form.get("history") ?? "[]"));
      userText = form.get("userText");
      languageCode = form.get("languageCode");
      audio = form.get("audio");
    } else {
      const body: unknown = await request.json();
      if (typeof body !== "object" || body === null) throw new Error("Invalid body");
      const fields = body as Record<string, unknown>;
      ({ cartId, callId, history, userText, languageCode } = fields);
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
    (languageCode != null && (typeof languageCode !== "string" || !isVoiceLanguage(languageCode))) ||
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
    const activeLanguage = typeof languageCode === "string" && isVoiceLanguage(languageCode)
      ? languageCode
      : isVoiceLanguage(cart.preferred_language) ? cart.preferred_language : "en-IN";
    let activeCallId = typeof callId === "string" ? callId : null;
    let savedHistory: TranscriptMessage[] = [];
    let previousOutcome: "called" | "recovered" | "callback" = "called";
    let previousSummary = "";
    let previousDiscount = "";
    if (callId) {
      const { data: call, error: callError } = await supabase
        .from("recovery_calls")
        .select("id,transcript,outcome,summary,discount_offered,completed_at")
        .eq("id", callId)
        .eq("cart_id", cartId)
        .maybeSingle();
      if (callError) {
        console.error("Could not load call:", callError.message);
        return Response.json({ error: "Could not load the call." }, { status: 500 });
      }
      if (!call) return Response.json({ error: "Call not found for this cart." }, { status: 404 });
      if (call.completed_at) return Response.json({ error: "This call has already ended." }, { status: 409 });
      if (!isHistory(call.transcript)) throw new Error("Stored call transcript is invalid.");
      savedHistory = call.transcript;
      previousOutcome = call.outcome;
      previousSummary = call.summary;
      previousDiscount = call.discount_offered;
    } else {
      const { data: newCall, error: createError } = await supabase
        .from("recovery_calls")
        .insert({ cart_id: cartId })
        .select("id")
        .single();
      if (createError || !newCall) {
        console.error("Could not start call:", createError?.message);
        return Response.json({ error: "Could not start the call." }, { status: 500 });
      }
      activeCallId = newCall.id;
    }
    if (!activeCallId) throw new Error("Call ID is missing.");

    const { data: turnNumber, error: reserveError } = await supabase.rpc("reserve_recovery_turn", {
      p_cart_id: cartId,
      p_call_id: activeCallId,
    });
    if (reserveError) {
      console.error("Could not reserve call turn:", reserveError.message);
      return Response.json({ error: "Could not reserve the call turn." }, { status: 500 });
    }
    if (turnNumber === null) {
      const wrapUp = languages[activeLanguage].wrapUp;
      const transcript: TranscriptMessage[] = [
        ...savedHistory,
        { role: "assistant", text: wrapUp },
      ];
      const outcome = cart.status === "recovered" ? "recovered" : previousOutcome;
      const { error: saveError } = await supabase.rpc("save_recovery_turn", {
        p_cart_id: cartId,
        p_call_id: activeCallId,
        p_transcript: transcript,
        p_outcome: outcome,
        p_summary: previousSummary,
        p_discount_offered: previousDiscount,
      });
      if (saveError) {
        console.error("Could not save call wrap-up:", saveError.message);
        return Response.json({ error: "Could not save the call wrap-up." }, { status: 500 });
      }
      const classification = await finishCall(supabase, cartId, activeCallId, activeLanguage);
      return Response.json({
        callId: activeCallId, replyText: wrapUp, userText: "", audioBase64: null,
        outcome, discountOffered: previousDiscount, completed: true, turnCount: 8,
        intentTag: classification.intentTag, managerSummary: classification.summary,
      });
    }

    const spokenText = audio instanceof File
      ? await speechToText(audio, activeLanguage)
      : typeof userText === "string" ? userText.trim() : "";
    if (spokenText.length > 2500) {
      return Response.json({ error: "Your transcribed response is too long. Please try a shorter response." }, { status: 400 });
    }
    const localizedItems = await Promise.all(cart.items.map((item) => translateText(item.name, activeLanguage)));
    const reply = await generateRecoveryReply(
      { ...cart, preferred_language: activeLanguage }, savedHistory, spokenText || undefined, localizedItems,
    );
    let audioBase64: string | null = null;
    let audioWarning: string | null = null;
    try {
      audioBase64 = await textToSpeech(reply.reply_text, activeLanguage);
    } catch (error) {
      console.error("Speech synthesis unavailable:", error);
      audioWarning = "Voice audio is unavailable for this reply. You can continue using the transcript.";
    }
    const transcript: TranscriptMessage[] = [
      ...savedHistory,
      ...(spokenText ? [{ role: "user" as const, text: spokenText }] : []),
      { role: "assistant", text: reply.reply_text },
    ];
    const outcome = cart.status === "recovered" ? "recovered" : reply.outcome;
    const { data: savedCallId, error: saveError } = await supabase.rpc("save_recovery_turn", {
      p_cart_id: cartId,
      p_call_id: activeCallId,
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
      audioWarning,
      outcome,
      discountOffered: reply.discount_offered,
      localizedCartSummary: cart.items.map((item, index) => ({
        original: item.name, translated: localizedItems[index],
      })),
      completed: false,
      turnCount: turnNumber,
    });
  } catch (error) {
    console.error("Could not complete call turn:", error);
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return Response.json({ error: "The call service timed out. Please try again; the reserved turn still counts." }, { status: 504 });
    }
    const message = error instanceof Error ? error.message : "Could not complete the call turn.";
    return Response.json({ error: message }, { status: 502 });
  }
}
