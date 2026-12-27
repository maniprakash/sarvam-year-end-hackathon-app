import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";

test("dashboard API starts a call and persists a recorded callback turn", async (t) => {
  const port = await new Promise((resolvePort, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolvePort(address.port));
    });
  });
  const base = `http://127.0.0.1:${port}`;
  let output = "";
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    env: {
      ...process.env,
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_SUPABASE_URL: "https://mock-supabase.invalid",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
      SARVAM_API_KEY: "test-key",
      NODE_OPTIONS: `--require=${resolve("tests/integration/mock-upstreams.cjs")}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });
  t.after(() => server.kill());

  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const response = await fetch(base);
      if (response.ok) { ready = true; break; }
    } catch {
      await sleep(100);
    }
  }
  assert.ok(ready, `Server failed to start: ${output}`);
  const cartId = "10000000-0000-4000-8000-000000000001";
  const headers = { Authorization: "Bearer authorized-token" };
  assert.equal((await fetch(`${base}/api/carts`)).status, 401);
  assert.equal((await fetch(`${base}/api/call/turn`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/api/call/finish`, { method: "POST" })).status, 401);
  assert.equal((await fetch(`${base}/api/call/history?cartId=${cartId}`)).status, 401);
  assert.equal((await fetch(`${base}/api/call/history?cartId=bad`, { headers })).status, 400);
  assert.equal((await fetch(`${base}/api/carts`, { headers: { Authorization: "Bearer invalid-token" } })).status, 401);
  assert.equal((await fetch(`${base}/api/carts`, { headers: { Authorization: "Bearer unauthorized-token" } })).status, 403);
  const cartResponse = await fetch(`${base}/api/carts`, { headers });
  assert.equal(cartResponse.status, 200);
  const initialDashboard = await cartResponse.json();
  assert.equal(initialDashboard.carts[0].status, "pending");
  assert.equal(initialDashboard.analytics.completed_calls, 0);
  assert.equal(initialDashboard.analytics.total_value, 999);

  const invalid = await fetch(`${base}/api/call/turn`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ cartId: "bad", history: [] }),
  });
  assert.equal(invalid.status, 400);

  const first = await fetch(`${base}/api/call/turn`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ cartId, history: [] }),
  });
  assert.equal(first.status, 200, await first.clone().text());
  const initial = await first.json();
  assert.equal(initial.outcome, "called");
  assert.equal(initial.audioBase64, "d2F2");
  assert.equal(initial.turnCount, 1);
  assert.deepEqual(initial.localizedCartSummary, [{ original: "Kurta", translated: "hi-IN: Kurta" }]);
  assert.equal((await (await fetch(`${base}/api/carts`, { headers })).json()).carts[0].status, "called");
  assert.deepEqual((await (await fetch(`${base}/api/call/history?cartId=${cartId}`, { headers })).json()).calls, []);

  const limited = await fetch(`${base}/api/call/turn`, {
    method: "POST",
    headers: { Authorization: "Bearer rate-limited-token", "content-type": "application/json" },
    body: JSON.stringify({ cartId, history: [] }),
  });
  assert.equal(limited.status, 429);

  const form = new FormData();
  form.append("cartId", cartId);
  form.append("callId", initial.callId);
  form.append("history", JSON.stringify([{ role: "assistant", text: initial.replyText }]));
  form.append("languageCode", "ta-IN");
  form.append("audio", new Blob(["recording"], { type: "audio/webm" }), "recording.webm");
  const second = await fetch(`${base}/api/call/turn`, { method: "POST", headers, body: form });
  assert.equal(second.status, 200, await second.clone().text());
  const response = await second.json();
  assert.equal(response.callId, initial.callId);
  assert.equal(response.userText, "Call me later");
  assert.equal(response.outcome, "callback");
  assert.equal(response.turnCount, 2);
  assert.equal(response.localizedCartSummary[0].translated, "ta-IN: Kurta");
  assert.equal((await (await fetch(`${base}/api/carts`, { headers })).json()).carts[0].status, "callback");

  const oversized = new FormData();
  oversized.append("cartId", cartId);
  oversized.append("callId", initial.callId);
  oversized.append("history", "[]");
  oversized.append("audio", new Blob([new Uint8Array(3 * 1024 * 1024 + 1)], { type: "audio/webm" }), "recording.webm");
  const tooLarge = await fetch(`${base}/api/call/turn`, { method: "POST", headers, body: oversized });
  assert.equal(tooLarge.status, 413);

  for (let turn = 3; turn <= 8; turn++) {
    const languageCode = ({ 3: "kn-IN", 4: "od-IN", 5: "ta-IN" })[turn] ?? "en-IN";
    const next = await fetch(`${base}/api/call/turn`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({ cartId, callId: initial.callId, history: [], userText: "Continue", languageCode }),
    });
    assert.equal(next.status, 200, await next.clone().text());
    const result = await next.json();
    assert.equal(result.turnCount, turn);
    if (turn <= 5) {
      assert.equal(result.audioBase64, null);
      assert.match(result.audioWarning, /Voice audio is unavailable/);
      assert.ok(result.replyText);
      assert.equal(result.localizedCartSummary[0].translated, turn === 5 ? "ta-IN: Kurta" : "Kurta");
    }
  }
  const wrap = await fetch(`${base}/api/call/turn`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, callId: initial.callId, history: [], userText: "Continue", languageCode: "hi-IN" }),
  });
  assert.equal(wrap.status, 200, await wrap.clone().text());
  const finished = await wrap.json();
  assert.equal(finished.completed, true);
  assert.equal(finished.turnCount, 8);
  assert.equal(finished.audioBase64, null);
  assert.match(finished.replyText, /धन्यवाद/);
  assert.equal(finished.intentTag, "Callback Later");
  assert.equal(finished.managerSummary, "The customer requested a callback.");
  const dashboard = await (await fetch(`${base}/api/carts`, { headers })).json();
  assert.equal(dashboard.analytics.completed_calls, 1);
  assert.equal(dashboard.analytics.latest_intents[cartId], "Callback Later");
  const savedHistory = await fetch(`${base}/api/call/history?cartId=${cartId}`, { headers });
  assert.equal(savedHistory.status, 200);
  const { calls } = await savedHistory.json();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].intent_tag, "Callback Later");
  assert.equal(calls[0].summary, "The customer requested a callback.");
  assert.equal(calls[0].outcome, finished.outcome);
  assert.equal(calls[0].transcript.filter((entry) => entry.text === "Continue").length, 6);
  assert.ok(calls[0].transcript.some((entry) => entry.text === "Call me later"));
  assert.equal(calls[0].transcript.at(-1).text, finished.replyText);
  assert.deepEqual((await (await fetch(`${base}/api/call/history?cartId=10000000-0000-4000-8000-000000000002`, { headers })).json()).calls, []);
  const finish = await fetch(`${base}/api/call/finish`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, callId: initial.callId, languageCode: "hi-IN" }),
  });
  assert.equal(finish.status, 200, await finish.clone().text());
  assert.equal((await finish.json()).intentTag, "Callback Later");
  const afterFinish = await fetch(`${base}/api/call/turn`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, callId: initial.callId, history: [], userText: "Continue" }),
  });
  assert.equal(afterFinish.status, 409);

  const unsupported = await fetch(`${base}/api/call/turn`, {
    method: "POST",
    headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, history: [], languageCode: "as-IN" }),
  });
  assert.equal(unsupported.status, 400);

  const newCallResponse = await fetch(`${base}/api/call/turn`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, history: [], languageCode: "en-IN" }),
  });
  assert.equal(newCallResponse.status, 200, await newCallResponse.clone().text());
  const newCall = await newCallResponse.json();
  const explicitFinish = await fetch(`${base}/api/call/finish`, {
    method: "POST", headers: { ...headers, "content-type": "application/json" },
    body: JSON.stringify({ cartId, callId: newCall.callId, languageCode: "en-IN" }),
  });
  assert.equal(explicitFinish.status, 200, await explicitFinish.clone().text());
  assert.deepEqual(await explicitFinish.json(), {
    intentTag: null, summary: "The customer did not provide a response.",
  });
  assert.equal((await (await fetch(`${base}/api/carts`, { headers })).json()).analytics.completed_calls, 1);
});
