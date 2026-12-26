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

globalThis.fetch = async (input, options = {}) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  const headers = new Headers(options.headers);
  if (url.hostname === "api.sarvam.ai") {
    if (url.pathname === "/v2/chat/completions") {
      const request = JSON.parse(options.body);
      const callback = request.messages.at(-1).content === "Call me later";
      return Response.json({ choices: [{ message: { content: JSON.stringify({
        reply_text: callback ? "I will note your request." : "You left a kurta in your cart.",
        outcome: callback ? "callback" : "called",
        discount_offered: "",
        summary: callback ? "Customer requested a callback." : "Cart reminder.",
      }) } }] });
    }
    if (url.pathname === "/text-to-speech") return Response.json({ audios: ["d2F2"] });
    if (url.pathname === "/speech-to-text") return Response.json({ transcript: "Call me later" });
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
    if (url.pathname.endsWith("/recovery_calls")) return Response.json(call ? [call] : []);
    if (url.pathname.endsWith("/rpc/save_recovery_turn")) {
      const body = JSON.parse(options.body);
      if (body.p_call_id && body.p_call_id !== callId) return Response.json({ message: "Unknown call" }, { status: 400 });
      if (body.p_cart_id !== cart.id || !Array.isArray(body.p_transcript) ||
          (body.p_call_id && (body.p_transcript.length !== 3 ||
            body.p_transcript[1].role !== "user" || body.p_transcript[1].text !== "Call me later" ||
            body.p_transcript[2].role !== "assistant")) ||
          (!body.p_call_id && (body.p_transcript.length !== 1 || body.p_transcript[0].role !== "assistant"))) {
        return Response.json({ message: "Invalid saved transcript" }, { status: 400 });
      }
      call = { id: callId, cart_id: cart.id, transcript: body.p_transcript, outcome: body.p_outcome };
      cart.status = body.p_outcome;
      return Response.json(callId);
    }
    return Response.json({ message: "Unexpected database endpoint" }, { status: 500 });
  }
  throw new Error(`Unexpected external request in integration test: ${url.hostname}`);
};
