import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { pool } from "./db.js";
import { config, googleEnabled, isAllowed } from "./config.js";

const options = {
  database: pool,
  secret: config.authSecret,
  baseURL: config.baseUrl,
  trustedOrigins: [config.baseUrl],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
  },
  socialProviders: googleEnabled()
    ? { google: { clientId: config.google.clientId, clientSecret: config.google.clientSecret } }
    : {},
  databaseHooks: {
    user: {
      create: {
        // Private site: refuse any account whose e-mail is not in ALLOWED_EMAILS
        // (applies to e-mail sign-up AND to "Sign in with Google").
        before: async user => {
          if (!isAllowed(user.email)) {
            throw new APIError("FORBIDDEN", { message: "This e-mail address is not allowed on this site." });
          }
          return { data: user };
        },
      },
    },
  },
};

export const auth = betterAuth(options);

export async function migrateAuth() {
  const { runMigrations } = await getMigrations(options);
  await runMigrations();
}
