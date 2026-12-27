const cart = {
  id: "10000000-0000-4000-8000-000000000001",
  customer_name: "Test Customer",
  phone: "+919000000001",
  preferred_language: "hi-IN",
  items: [{ name: "Kurta", qty: 1, price: 999 }],
  cart_total: 999,
  status: "pending",
  created_at: "2026-01-01T00:00:00Z",
};
const callId = "20000000-0000-4000-8000-000000000001";
let call;
let chatRequests = 0;
let expectedLanguage;

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  const headers = new Headers(options.headers);
  if (url.hostname === "api.sarvam.ai") {
    if (url.pathname === "/v2/systemone") {
      const request = JSON.parse(options.body);
      if (request.model !== "sarvam-prism" || request.questions.intent.type !== "choice") throw new Error("Invalid classification request");
      return Response.json({ answers: { intent: { type: "choice", choice: "Callback Later" } } });
    }
    if (url.pathname === "/v2/chat/completions") {
      const request = JSON.parse(options.body);
      if (request.model === "sarvam-105b") {
        return Response.json({ choices: [{ message: { content: JSON.stringify({
          intent_tag: "Callback Later", summary: "The customer requested a callback.",
        }) } }] });
      }
      chatRequests++;
      if (request.max_tokens !== 250) throw new Error("Chat token limit not set");
      if (expectedLanguage && !request.messages[0].content.includes(expectedLanguage)) throw new Error("Wrong chat language");
      const callback = request.messages.at(-1).content === "Call me later";
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        reply_text: callback ? "I will note your request." : "You left a kurta in your cart.",
        outcome: callback ? "callback" : "called",
        discount_offered: "",
        summary: callback ? "Customer requested a callback." : "Cart reminder.",
      }) } }] });
    }
    if (url.pathname === "/text-to-speech") {
      const request = JSON.parse(options.body);
      if (expectedLanguage && request.language_code !== expectedLanguage) throw new Error("Wrong synthesis language");
      expectedLanguage = undefined;
      if (request.language_code === "kn-IN" || request.language_code === "ta-IN" && chatRequests > 2) {
        return Response.json({ error: { message: "Speech unavailable" } }, { status: 503 });
      }
      if (request.language_code === "od-IN") throw new DOMException("Timed out", "TimeoutError");
      return Response.json({ audios: ["d2F2"] });
    }
    if (url.pathname === "/speech-to-text") {
      if (options.body.get("language_code") !== "ta-IN") throw new Error("Wrong transcription language");
      expectedLanguage = "ta-IN";
      return Response.json({ transcript: "Call me later" });
    }
    if (url.pathname === "/translate") {
      const request = JSON.parse(options.body);
      if (request.model !== "mayura:v1") throw new Error("Wrong translation model");
      if (request.target_language_code === "kn-IN") return Response.json({ error: { message: "Translation unavailable" } }, { status: 503 });
      if (request.target_language_code === "od-IN") throw new DOMException("Timed out", "TimeoutError");
      return Response.json({ translated_text: `${request.target_language_code}: ${request.input}` });
    }
    return Response.json({ error: { message: "Unexpected Sarvam endpoint" } }, { status: 500 });
  }
  if (url.hostname === "mock-supabase.invalid") {
    const token = headers.get("authorization");
    if (url.pathname === "/auth/v1/user") {
      if (token !== "Bearer authorized-token" && token !== "Bearer unauthorized-token" && token !== "Bearer rate-limited-token") {
        return Response.json({ message: "Invalid token" }, { status: 401 });
      }
      return Response.json({
        id: token !== "Bearer unauthorized-token"
          ? "30000000-0000-4000-8000-000000000001"
          : "30000000-0000-4000-8000-000000000002",
        aud: "authenticated",
        role: "authenticated",
      });
    }
    if (url.pathname.endsWith("/authorized_users")) {
      return Response.json(token === "Bearer authorized-token" || token === "Bearer rate-limited-token"
        ? [{ user_id: "30000000-0000-4000-8000-000000000001" }]
        : []);
    }
    if (url.pathname.endsWith("/rpc/consume_recovery_rate_limit")) {
      return Response.json(token === "Bearer authorized-token");
    }
    if (token !== "Bearer authorized-token") {
      return Response.json({ message: "Not authorized" }, { status: 403 });
    }
    if (url.pathname.endsWith("/abandoned_carts")) return Response.json([cart]);
    if (url.pathname.endsWith("/rpc/recovery_analytics")) return Response.json({
      total_value: cart.cart_total,
      completed_calls: call?.completed_at ? 1 : 0,
      recovered_count: cart.status === "recovered" ? 1 : 0,
      recovered_value: cart.status === "recovered" ? cart.cart_total : 0,
      recovery_rate: cart.status === "recovered" ? 100 : 0,
      latest_intents: call?.completed_at ? { [cart.id]: call.intent_tag } : {},
    });
    if (url.pathname.endsWith("/recovery_calls")) {
      if (options.method === "POST") {
        chatRequests = 0;
        call = { id: callId, cart_id: cart.id, transcript: [], outcome: "called", summary: "", discount_offered: "", turn_count: 0 };
        return Response.json(call);
      }
      if (options.method === "PATCH") {
        if (!call || call.completed_at) return Response.json([]);
        call = { ...call, ...JSON.parse(options.body) };
      }
      if (url.searchParams.has("completed_at") && options.method !== "PATCH") {
        return Response.json(call?.completed_at && url.searchParams.get("cart_id") === `eq.${cart.id}` ? [call] : []);
      }
      return Response.json(headers.get("accept")?.includes("application/vnd.pgrst.object")
        ? call : call ? [call] : []);
    }
    if (url.pathname.endsWith("/rpc/reserve_recovery_turn")) {
      if (!call || call.turn_count >= 8) return Response.json(null);
      return Response.json(++call.turn_count);
    }
    if (url.pathname.endsWith("/rpc/save_recovery_turn")) {
      const body = JSON.parse(options.body);
      if (body.p_call_id && body.p_call_id !== callId) return Response.json({ message: "Unknown call" }, { status: 400 });
      if (body.p_cart_id !== cart.id || !Array.isArray(body.p_transcript) ||
          body.p_transcript.at(-1)?.role !== "assistant" || chatRequests > 8) {
        return Response.json({ message: "Invalid saved transcript" }, { status: 400 });
      }
      call = { ...call, transcript: body.p_transcript, outcome: body.p_outcome, summary: body.p_summary, discount_offered: body.p_discount_offered };
      cart.status = body.p_outcome;
      return Response.json(callId);
    }
    return Response.json({ message: "Unexpected database endpoint" }, { status: 500 });
  }
  throw new Error(`Unexpected external request in integration test: ${url.hostname}`);
};
