/**
 * Password and token handling. Passwords are stored as scrypt hashes; session
 * cookies and order links are random tokens stored as SHA-256 hashes, so a
 * copy of the database is not enough to sign in as anyone.
 */

import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scryptAsync(password.normalize("NFKC"), salt, 64);
  return `scrypt$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !salt || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await scryptAsync(password.normalize("NFKC"), Buffer.from(salt, "base64url"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const codeAlphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/** A short code without look-alike characters, for order links. */
export function newCode(length = 8): string {
  const bytes = randomBytes(length);
  let code = "";
  for (const byte of bytes) code += codeAlphabet[byte % codeAlphabet.length];
  return code;
}

const passcodeWords = [
  "olive", "crust", "basil", "oven", "slice", "harbor", "pier", "dune", "gull", "tide", "sauce", "dough", "anchor", "beach", "shell", "wave",
  "sand", "boat", "sail", "crab", "clam", "garlic", "pepper", "tomato", "onion", "cheese", "flour", "peel", "stone", "bridge", "marsh", "heron",
];

/**
 * A readable starting passcode such as "olive-4821-crust-heron". About 300
 * million possibilities, which matters for the kitchen login: it keeps its
 * passcode as its password.
 */
export function newPasscode(): string {
  const pick = () => passcodeWords[randomBytes(1)[0] % passcodeWords.length];
  const digits = String(1000 + (randomBytes(2).readUInt16BE() % 9000));
  return `${pick()}-${digits}-${pick()}-${pick()}`;
}
