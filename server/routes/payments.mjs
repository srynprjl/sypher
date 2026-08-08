// Payments — membership checkout. The plan/amount come from a server-side
// whitelist (helpers.mjs PLANS), never the client. Card/CVV are hashed and
// only the last 4 digits are kept.
import { Router } from "express";
import * as dbPayments from "../db/payments.mjs";
import { clientIp } from "../geo.mjs";
import { detectBrand, hash, paymentLimiter, PLANS } from "./helpers.mjs";

export function paymentRoutes() {
  const router = Router();

  router.post("/payments", paymentLimiter, async (req, res) => {
    const { name, email, cardNumber, expiry, cvv, plan } = req.body || {};
    if (typeof name !== "string" || name.trim().length < 1 || name.trim().length > 80)
      return res.status(400).json({ error: "Please enter the name on the card" });
    if (typeof email !== "string" || email.trim().length < 3 || email.trim().length > 120 || !email.includes("@"))
      return res.status(400).json({ error: "Please enter a valid email" });
    const digits = String(cardNumber || "").replace(/\D/g, "");
    if (digits.length < 13 || digits.length > 19)
      return res.status(400).json({ error: "Card number looks wrong (13–19 digits)" });
    if (typeof expiry !== "string" || !/^\d{2}\/\d{2}$/.test(expiry))
      return res.status(400).json({ error: "Expiry must be MM/YY" });
    const cvvDigits = String(cvv || "").replace(/\D/g, "");
    if (cvvDigits.length < 3 || cvvDigits.length > 4)
      return res.status(400).json({ error: "CVV must be 3–4 digits" });

    // Plan comes from a server-side whitelist — the client never sets the price.
    const chosen = PLANS[typeof plan === "string" ? plan : "boost"] || PLANS.boost;

    const payment = await dbPayments.createPayment({
      name: name.trim().slice(0, 80),
      email: email.trim().slice(0, 120),
      card_brand: detectBrand(digits),
      card_last4: digits.slice(-4),
      card_hash: hash(`${digits}:${process.env.JWT_SECRET || "nefonym"}`),
      expiry: expiry.trim().slice(0, 5),
      cvv_hash: hash(cvvDigits),
      plan: chosen.label,
      amount: chosen.amount,
      status: "success",
      ip: clientIp(req),
      user_agent: String(req.headers["user-agent"] || "").slice(0, 240),
    });

    res.status(201).json({
      ok: true,
      status: "success",
      payment_id: payment.id,
      plan: chosen.label,
      amount: chosen.amount,
      message: "Payment successful — welcome to the club.",
    });
  });

  return router;
}
