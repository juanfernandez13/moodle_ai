import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { cookieEntrySchema } from "./http.ts";

/**
 * The Moodle login, carried by the browser so that any server instance can rebuild it. Only what is needed to keep
 * talking to one Moodle: where, which cookies, a display name and when it ends. Never a password or a username.
 *
 * Format: `e1.<base64url(iv | ciphertext | tag)>` (AES-256-GCM, key = SHA-256 of the secret, fresh IV per seal) when a
 * secret is configured; `p1.<base64url(JSON)>` (plain) when it is not. Neither mode is ever accepted in place of the other.
 */
export const MINIMUM_SECRET_LENGTH = 32;
/** Browsers keep cookies up to about 4 KB; stay well below it (the name and attributes count too). */
export const MAXIMUM_SEALED_LENGTH = 3500;

const stateSchema = z.strictObject({
  v: z.literal(1),
  url: z.string().min(1).max(2048),
  cookies: z.array(cookieEntrySchema).max(16),
  name: z.string().max(200),
  exp: z.number().int().positive(),
});
export type SessionState = z.infer<typeof stateSchema>;

const IV_BYTES = 12,
  TAG_BYTES = 16;
const encoded = /^[A-Za-z0-9_-]+$/;
const keyOf = (secret: string) => createHash("sha256").update(secret, "utf8").digest();

/** The sealed cookie value, or null when it would be too large to send (the session then lives in memory only). */
export function sealSession(
  state: SessionState,
  secret: string | undefined,
): string | null {
  const json = Buffer.from(JSON.stringify(state), "utf8");
  let value: string;
  if (secret) {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
    const body = Buffer.concat([cipher.update(json), cipher.final()]);
    value = `e1.${Buffer.concat([iv, body, cipher.getAuthTag()]).toString("base64url")}`;
  } else value = `p1.${json.toString("base64url")}`;
  return value.length > MAXIMUM_SEALED_LENGTH ? null : value;
}

/** The state, or null for anything that is not a current, authentic value of the mode in force. Never throws. */
export function openSession(
  value: string,
  secret: string | undefined,
  now: number,
): SessionState | null {
  try {
    if (value.length > MAXIMUM_SEALED_LENGTH) return null;
    const dot = value.indexOf(".");
    const prefix = value.slice(0, dot),
      payload = value.slice(dot + 1);
    if (dot < 0 || !encoded.test(payload)) return null;
    let json: string;
    if (prefix === "e1") {
      if (!secret) return null;
      const bytes = Buffer.from(payload, "base64url");
      if (bytes.length < IV_BYTES + TAG_BYTES + 2) return null;
      const decipher = createDecipheriv(
        "aes-256-gcm",
        keyOf(secret),
        bytes.subarray(0, IV_BYTES),
      );
      decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
      json = Buffer.concat([
        decipher.update(bytes.subarray(IV_BYTES, bytes.length - TAG_BYTES)),
        decipher.final(),
      ]).toString("utf8");
    } else if (prefix === "p1") {
      if (secret) return null;
      json = Buffer.from(payload, "base64url").toString("utf8");
    } else return null;
    const parsed = stateSchema.safeParse(JSON.parse(json));
    return parsed.success && parsed.data.exp > now ? parsed.data : null;
  } catch {
    return null;
  }
}
