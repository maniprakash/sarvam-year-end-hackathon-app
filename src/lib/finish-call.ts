import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { classifySarvamCallOutcome } from "./sarvam";
import type { IntentTag, TranscriptMessage } from "./types";

export async function finishCall(
  supabase: SupabaseClient,
  cartId: string,
  callId: string,
  language: string,
): Promise<{ intentTag: IntentTag | null; summary: string }> {
  const { data: call, error } = await supabase.from("recovery_calls")
    .select("id,transcript,intent_tag,summary,completed_at")
    .eq("id", callId).eq("cart_id", cartId).maybeSingle();
  if (error) throw new Error(`Could not load call: ${error.message}`);
  if (!call) throw new Error("Call not found for this cart.");
  if (call.completed_at) return { intentTag: call.intent_tag, summary: call.summary };

  const transcript: TranscriptMessage[] = call.transcript;
  const classification = await classifySarvamCallOutcome(transcript, language);
  const { data: updated, error: updateError } = await supabase.from("recovery_calls")
    .update({
      intent_tag: classification.intent_tag,
      summary: classification.summary,
      completed_at: new Date().toISOString(),
    })
    .eq("id", callId).eq("cart_id", cartId).is("completed_at", null)
    .select("intent_tag,summary").maybeSingle();
  if (updateError) throw new Error(`Could not finish call: ${updateError.message}`);
  if (updated) return { intentTag: updated.intent_tag, summary: updated.summary };

  const { data: saved, error: readError } = await supabase.from("recovery_calls")
    .select("intent_tag,summary").eq("id", callId).eq("cart_id", cartId).single();
  if (readError) throw new Error(`Could not load completed call: ${readError.message}`);
  return { intentTag: saved.intent_tag, summary: saved.summary };
}
