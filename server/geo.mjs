// Lightweight IP geolocation with caching + graceful fallback.
// Uses the free ip-api.com endpoint (no key, ~45 req/min — we cache, so fine).

const cache = new Map();

function isPrivate(ip) {
  if (!ip) return true;
  if (ip.startsWith("::ffff:")) ip = ip.slice(7);
  if (ip === "127.0.0.1" || ip === "::1" || ip === "localhost") return true;
  if (/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return /^f[cd]|^fe[89ab]/.test(ip);
}

export async function lookupLocation(ip) {
  if (isPrivate(ip)) return { country: "Local", region: "", city: "Development" };
  if (cache.has(ip)) return cache.get(ip);
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city`, {
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const d = await res.json();
      const loc = {
        country: d.status === "success" ? d.country : "",
        region: d.status === "success" ? d.regionName : "",
        city: d.status === "success" ? d.city : "",
      };
      cache.set(ip, loc);
      return loc;
    }
  } catch {
    /* offline / blocked — fall through */
  }
  const loc = { country: "Unknown", region: "", city: "" };
  cache.set(ip, loc);
  return loc;
}

export function clientIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (fwd) {
    const first = String(fwd).split(",")[0].trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || "";
}
