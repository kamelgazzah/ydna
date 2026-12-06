import net from "node:net";

// Render puts several proxies (CDN edge + internal load balancers, 10.x.x.x) in front of the app,
// so req.ip with "trust proxy = 1" is an internal address. Find the real visitor IP instead.

const PRIVATE = [
  /^10\./, /^127\./, /^169\.254\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, // IPv4
  /^::1$/, /^f[cd]/i, /^fe80:/i,                                                                                           // IPv6
];

const clean = ip => String(ip || "").trim().replace(/^::ffff:/i, "");
const isPublic = ip => net.isIP(ip) > 0 && !PRIVATE.some(re => re.test(ip));

export function clientIp(req) {
  // 1. Set by the CDN edge itself (a visitor cannot forge it through the edge)
  for (const h of ["cf-connecting-ip", "true-client-ip"]) {
    const ip = clean(req.headers[h]);
    if (isPublic(ip)) return ip;
  }
  // 2. X-Forwarded-For: "client, proxy1, proxy2" -> first public address
  const chain = String(req.headers["x-forwarded-for"] || "").split(",").map(clean);
  const first = chain.find(isPublic);
  if (first) return first;
  // 3. Fallback (local development)
  return clean(req.ip || req.socket?.remoteAddress);
}
