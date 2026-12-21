// Same hash format as server/rescue.js (scrypt$N$r$p$salt$hash), without loading the server (no database needed).
import { randomBytes, scryptSync } from "node:crypto";

export function makeHashOnly(password, { N = 16384, r = 8, p = 1 } = {}) {
  const salt = randomBytes(16), hash = scryptSync(String(password), salt, 32, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${N}$${r}$${p}$${salt.toString("base64")}$${hash.toString("base64")}`;
}
