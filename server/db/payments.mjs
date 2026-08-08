// Payments logged from the membership checkout.
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";

export async function createPayment(p) {
  if (isMysql()) {
    const res = await run(
      `INSERT INTO payments (name, email, card_brand, card_last4, card_hash, expiry, cvv_hash, plan, amount, status, ip, user_agent)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [p.name, p.email, p.card_brand, p.card_last4, p.card_hash, p.expiry, p.cvv_hash, p.plan, p.amount, p.status, p.ip, p.user_agent]
    );
    const rows = await select("SELECT * FROM payments WHERE id = ?", [res.insertId]);
    return rows[0];
  }
  const pay = {
    id: ++sequence.payments,
    ...p,
    created_at: new Date().toISOString(),
  };
  memory.payments.push(pay);
  persistMemory();
  return pay;
}

export async function listPayments(limit = 100) {
  if (isMysql()) {
    return select("SELECT * FROM payments ORDER BY id DESC LIMIT ?", [limit]);
  }
  return memory.payments.slice(-limit).reverse();
}
