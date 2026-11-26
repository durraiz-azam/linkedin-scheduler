import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "crypto";

function key(): Buffer {
  const secret = process.env.TOKEN_SECRET || process.env.SESSION_SECRET;
  if (!secret) throw new Error("TOKEN_SECRET is not set");
  return scryptSync(secret, "dayline-linkedin-token", 32);
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decrypt(payload: string): string {
  const data = Buffer.from(payload, "base64url");
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const encrypted = data.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
