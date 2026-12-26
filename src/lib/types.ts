export type CartStatus = "pending" | "called" | "recovered" | "callback";
export type CallOutcome = Exclude<CartStatus, "pending">;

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

export type RecoveryReply = {
  reply_text: string;
  outcome: CallOutcome;
  discount_offered: string;
  summary: string;
};
