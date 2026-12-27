import assert from "node:assert/strict";
import { test } from "node:test";
import { requestMicrophone } from "../src/lib/microphone.ts";

test("microphone permissions preserve errors and successful streams", async () => {
  const stream = { getTracks: () => [] };
  assert.equal(await requestMicrophone(async () => stream, 100), stream);
  const denied = new DOMException("Denied", "NotAllowedError");
  await assert.rejects(requestMicrophone(async () => { throw denied; }, 100), { name: "NotAllowedError" });
});

test("a late microphone grant is stopped after the permission timeout", async () => {
  let grant;
  let stopped = 0;
  const pending = new Promise((resolve) => { grant = resolve; });
  await assert.rejects(requestMicrophone(() => pending, 5), /timed out/);
  grant({ getTracks: () => [{ stop: () => { stopped++; } }] });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(stopped, 1);
});
