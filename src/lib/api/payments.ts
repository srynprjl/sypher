import { request } from "./client";

// ── membership checkout ──
export const submitPayment = (body: {
  name: string;
  email: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
  plan: string;
}) =>
  request<{ ok: boolean; status: string; payment_id: number; plan: string; amount: number; message: string }>(
    "/payments",
    { method: "POST", body: JSON.stringify(body) }
  );
