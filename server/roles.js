import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth.js";

// Express middlewares: the session is always checked on the server, never trusted from the UI.
export function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
      if (!session) return res.status(401).json({ error: "not signed in" });
      if (roles.length && !roles.includes(session.user.role)) return res.status(403).json({ error: "forbidden" });
      req.user = session.user;
      next();
    } catch (e) {
      next(e);
    }
  };
}

export const requireUser = requireRole();
export const requireAdmin = requireRole("admin");
