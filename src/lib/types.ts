export type CartStatus = "pending" | "called" | "recovered" | "callback";
export type CallOutcome = Exclude<CartStatus, "pending">;
export type IntentTag = "High Intent" | "Price Sensitive" | "Callback Later" | "Not Interested";

export type RecoveryAnalytics = {
  total_value: number;
  completed_calls: number;
  recovered_count: number;
  recovered_value: number;
  recovery_rate: number;
  latest_intents: Record<string, IntentTag | null>;
};

export type CartItem = {
  name: string;
  qty: number;
  price: number;
};

export type AbandonedCart = {
  id: string;
  customer_name: string;
  phone: string;
  preferred_language: string;
  items: CartItem[];
  cart_total: number;
  status: CartStatus;
  created_at: string;
};

export type TranscriptMessage = {
  role: "assistant" | "user";
  text: string;
};

export type CompletedCall = {
  id: string;
  completed_at: string;
  intent_tag: IntentTag | null;
  summary: string;
  discount_offered: string;
  transcript: TranscriptMessage[];
};

export type RecoveryReply = {
  reply_text: string;
  outcome: CallOutcome;
  discount_offered: string;
  summary: string;
};
