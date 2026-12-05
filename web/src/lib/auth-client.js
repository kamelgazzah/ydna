import { createAuthClient } from "better-auth/react";

// Same origin as the API (one Render service), so no baseURL needed
export const authClient = createAuthClient();
