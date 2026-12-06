import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { getMigrations } from "better-auth/db/migration";
import { pool } from "./db.js";
import { config, googleEnabled, isAllowed, isAdminEmail } from "./config.js";

export const ROLES = ["admin", "dataadmin", "user"];   // dataadmin: scope to be defined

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
  user: {
    additionalFields: {
      // Never settable by the user (input: false): assigned by the server only
      role: { type: "string", required: false, defaultValue: "user", input: false },
      // Short "about" text shown in the account panel, editable by the user
      about: { type: "string", required: false, defaultValue: "", input: true },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // Private site: refuse any account whose e-mail is not in ALLOWED_EMAILS
        // (applies to e-mail sign-up AND to "Sign in with Google").
        before: async user => {
          if (!isAllowed(user.email)) {
            throw new APIError("FORBIDDEN", { message: "This e-mail address is not allowed on this site." });
          }
          return { data: { ...user, role: isAdminEmail(user.email) ? "admin" : "user" } };
        },
      },
      update: {
        before: async data => {
          const { role, ...rest } = data;            // role can never be changed through the auth API
          if (typeof rest.about === "string") rest.about = rest.about.slice(0, 500);
          if (typeof rest.name === "string") rest.name = rest.name.slice(0, 100);
          return { data: rest };
        },
      },
    },
  },
};

export const auth = betterAuth(options);

export async function migrateAuth() {
  const { runMigrations } = await getMigrations(options);
  await runMigrations();
  // Accounts created before roles existed, or admin list changed: grant "admin" from ADMIN_EMAILS
  if (config.adminEmails.length) {
    await pool.query(
      `UPDATE "user" SET role = 'admin' WHERE lower(email) = ANY($1) AND role IS DISTINCT FROM 'admin'`,
      [config.adminEmails]
    );
  }
  await pool.query(`UPDATE "user" SET role = 'user' WHERE role IS NULL`);
}
