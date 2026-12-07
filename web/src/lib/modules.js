import { useEffect, useState } from "react";
import { authClient } from "./auth-client.js";
import { api } from "./api.js";

// V0.6.3 — modules the signed-in user can open: SmartDNA · Généalogie (family trees) and the Y-SNP trees (J-SK1382…).
// One request per account, shared by the header, the home page and the page shown after sign-in.
let cache = { userId: null, promise: null };
export function loadModules(userId) {
  if (cache.userId !== userId || !cache.promise) cache = { userId, promise: api("/api/me/modules").catch(() => ({ msaken: false, phylo: [], admin: false })) };
  return cache.promise;
}
export function resetModules() { cache = { userId: null, promise: null }; }

export function useModules() {
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id || null;
  const [mods, setMods] = useState(null);
  useEffect(() => {
    if (!userId) { setMods(null); return; }
    let live = true;
    loadModules(userId).then(m => live && setMods(m));
    return () => { live = false; };
  }, [userId]);
  return mods;
}

/** Where a module opens. Msaken: the admin's home or the member's space. */
export const msakenHome = admin => (admin ? "/" : "/me");
export const phyloHome = slug => `/ysnp/${slug}`;
