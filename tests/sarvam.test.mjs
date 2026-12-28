import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { classifySarvamCallOutcome, generateRecoveryReply, speechToText, textToSpeech, translateText } from "../src/lib/sarvam.ts";
import { isVoiceLanguage } from "../src/lib/languages.ts";

const originalFetch = globalThis.fetch;
const originalKey = process.env.SARVAM_API_KEY;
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

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalKey === undefined) delete process.env.SARVAM_API_KEY;
  else process.env.SARVAM_API_KEY = originalKey;
});

test("chat sends cart, conversation, language, and JSON mode", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.sarvam.ai/v2/chat/completions");
    assert.equal(options.headers["api-subscription-key"], "test-key");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "sarvam-105b-conversations");
    assert.equal(body.max_tokens, 250);
    assert.deepEqual(body.response_format, { type: "json_object" });
    assert.match(body.messages[0].content, /hi-IN/);
    assert.match(body.messages[0].content, /Kurta/);
    assert.doesNotMatch(body.messages[0].content, /919000000001/);
    assert.deepEqual(body.messages.slice(1), [
      { role: "assistant", content: "Hello" },
      { role: "user", content: "Call me later" },
    ]);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      reply_text: "Sure", outcome: "callback", discount_offered: "", summary: "Callback requested",
    }) } }] });
  };
  assert.deepEqual(await generateRecoveryReply(cart, [{ role: "assistant", text: "Hello" }], "Call me later"), {
    reply_text: "Sure", outcome: "callback", discount_offered: "", summary: "Callback requested",
  });
});

test("Mayura translates item names and falls back on failures", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    requests++;
    assert.equal(url, "https://api.sarvam.ai/translate");
    assert.deepEqual(JSON.parse(options.body), {
      input: "Kurta", source_language_code: "en-IN", target_language_code: "hi-IN", model: "mayura:v1",
    });
    return Response.json({ translated_text: "कुर्ता" });
  };
  assert.equal(await translateText("Kurta", "en-IN"), "Kurta");
  assert.equal(requests, 0);
  assert.equal(await translateText("Kurta", "hi-IN"), "कुर्ता");
  globalThis.fetch = async () => Response.json({ error: { message: "Unavailable" } }, { status: 503 });
  assert.equal(await translateText("Kurta", "hi-IN"), "Kurta");
});

test("Mayura timeouts retain original text and Assamese remains an unsupported voice", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async () => { throw new DOMException("Timed out", "TimeoutError"); };
  for (const language of ["ta-IN", "kn-IN", "od-IN", "as-IN"]) {
    assert.equal(await translateText("Kurta", language), "Kurta");
  }
  assert.equal(isVoiceLanguage("as-IN"), false);
  assert.equal(isVoiceLanguage("od-IN"), true);
});

test("chat rejects malformed structured responses", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async () => Response.json({
    choices: [{ message: { content: JSON.stringify({ reply_text: "Hello", outcome: "unknown" }) } }],
  });
  await assert.rejects(generateRecoveryReply(cart, []), /invalid recovery reply/);
});

test("classifies completed transcripts and handles unavailable or invalid classifications", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  const transcript = [{ role: "user", text: "Call me later" }];
  let requests = 0;
  globalThis.fetch = async (url, options) => {
    requests++;
    assert.equal(options.headers["api-subscription-key"], "test-key");
    const body = JSON.parse(options.body);
    if (url.endsWith("/v2/systemone")) {
      assert.equal(body.model, "sarvam-prism");
      assert.equal(body.state.language, "ta-IN");
      assert.equal(body.questions.intent.type, "choice");
      return Response.json({ answers: { intent: { type: "choice", choice: "Callback Later" } } });
    }
    assert.equal(url, "https://api.sarvam.ai/v2/chat/completions");
    assert.equal(body.model, "sarvam-105b");
    assert.match(body.messages[0].content, /ta-IN/);
    return Response.json({ choices: [{ message: { content: JSON.stringify({
      summary: "The customer requested a callback.",
    }) } }] });
  };
  assert.equal((await classifySarvamCallOutcome([], "ta-IN")).intent_tag, null);
  assert.equal(requests, 0);
  assert.deepEqual(await classifySarvamCallOutcome(transcript, "ta-IN"), {
    intent_tag: "Callback Later", summary: "The customer requested a callback.",
  });
  globalThis.fetch = async () => Response.json({ answers: { intent: { type: "choice", choice: "unknown" } } });
  assert.equal((await classifySarvamCallOutcome(transcript, "ta-IN")).intent_tag, null);
  globalThis.fetch = async () => Response.json({ error: { message: "Unavailable" } }, { status: 503 });
  assert.equal((await classifySarvamCallOutcome(transcript, "ta-IN")).intent_tag, null);
});

test("speech synthesis uses a valid model-specific speaker and returns audio", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.sarvam.ai/text-to-speech");
    assert.deepEqual(JSON.parse(options.body), {
      text: "Hello", language_code: "hi-IN", model: "bulbul:v4-flash", speaker: "priya_hi_recovery",
      output_audio_codec: "mp3",
    });
    return Response.json({ audios: ["d2F2"] });
  };
  assert.equal(await textToSpeech("Hello", "hi-IN"), "d2F2");
  await assert.rejects(textToSpeech("Hello", "xx-IN"), /Unsupported voice language/);
});

test("speech transcription sends an audio file and the requested language", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  for (const [inputType, expectedType, extension] of [
    ["audio/webm", "audio/webm", "webm"],
    ["audio/webm;codecs=opus", "audio/webm", "webm"],
    ["audio/ogg;codecs=opus", "audio/ogg", "ogg"],
    ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "mp4"],
  ]) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://api.sarvam.ai/speech-to-text");
      assert.equal(options.body.get("model"), "saaras:v3");
      assert.equal(options.body.get("language_code"), "ta-IN");
      const file = options.body.get("file");
      assert.equal(file.type, expectedType);
      assert.equal(file.name, `recording.${extension}`);
      assert.equal(await file.text(), "audio");
      return Response.json({ transcript: " vanakkam " });
    };
    assert.equal(await speechToText(new Blob(["audio"], { type: inputType }), "ta-IN"), "vanakkam");
  }
});

test("speech synthesis rejects audio larger than the response limit", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async () => Response.json({ audios: ["A".repeat(3_000_001)] });
  await assert.rejects(textToSpeech("Hello", "en-IN"), /generated audio is too large/);
});

test("upstream errors include their status and message", async () => {
  process.env.SARVAM_API_KEY = "test-key";
  globalThis.fetch = async () => Response.json({ error: { message: "Invalid request" } }, { status: 400 });
  await assert.rejects(textToSpeech("Hello", "en-IN"), /HTTP 400.*Invalid request/);
});
