// Visits (tracking).
import { isMysql, memory, persistMemory, run, select, sequence } from "./index.mjs";

export async function addVisit(v) {
  if (isMysql()) {
    await run(
      `INSERT INTO visits (session_id, ip, country, region, city, user_agent, platform, path)
       VALUES (?,?,?,?,?,?,?,?)`,
      [v.session_id, v.ip, v.country, v.region, v.city, v.user_agent, v.platform, v.path]
    );
    return;
  }
  memory.visits.push({ id: ++sequence.visits, ...v, created_at: new Date().toISOString() });
  persistMemory();
}

export async function getVisits(sessionId, limit = 50) {
  if (isMysql()) {
    return select("SELECT * FROM visits WHERE session_id = ? ORDER BY id DESC LIMIT ?", [sessionId, limit]);
  }
  return memory.visits.filter((v) => v.session_id === sessionId).slice(-limit).reverse();
}

export async function listVisits(limit = 200) {
  if (isMysql()) {
    return select("SELECT * FROM visits ORDER BY id DESC LIMIT ?", [limit]);
  }
  return memory.visits.slice(-limit).reverse();
}
