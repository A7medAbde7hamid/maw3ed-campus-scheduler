// National-ID encryption at rest: AES-GCM for the value, HMAC for lookups.
// The key material comes from the function's secrets, never from the database.
const encoder = new TextEncoder();
type KeySet = { aes: CryptoKey; hmac: CryptoKey };
let legacyKeys: KeySet | null = null;
let currentKeys: KeySet | null = null;

function secretBytes() {
  const raw = Deno.env.get("NATIONAL_ID_KEY");
  if (!raw) throw new Error("NATIONAL_ID_KEY missing");
  return Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
}

// v1: the secret used directly as an AES key and as an HMAC key. It is kept only
// so rows written before the split can still be read; nothing new is written
// with it.
async function legacyKeySet(): Promise<KeySet> {
  if (legacyKeys) return legacyKeys;
  const bytes = secretBytes();
  legacyKeys = {
    aes: await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]),
    hmac: await crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]),
  };
  return legacyKeys;
}

// v2: two independent keys derived from the same secret with HKDF, so the key
// that encrypts a national ID is not the key that signs its hash. The stored
// value carries a "v2:" prefix, which is how decryption knows which key to use.
async function currentKeySet(): Promise<KeySet> {
  if (currentKeys) return currentKeys;
  const base = await crypto.subtle.importKey("raw", secretBytes(), "HKDF", false, ["deriveKey"]);
  const salt = encoder.encode("maw3ed.national-id.v2");
  const aes = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: encoder.encode("aes-256-gcm") },
    base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"],
  );
  const hmac = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: encoder.encode("hmac-sha256") },
    base, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"],
  );
  currentKeys = { aes, hmac };
  return currentKeys;
}
const b64 = (buffer: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
export async function encryptId(value: string) {
  const { aes } = await currentKeySet();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, encoder.encode(value));
  return `v2:${b64(iv)}.${b64(cipher)}`;
}
export async function decryptId(value?: string | null) {
  if (!value) return "";
  try {
    const isCurrent = value.startsWith("v2:");
    const { aes } = isCurrent ? await currentKeySet() : await legacyKeySet();
    const [iv, data] = (isCurrent ? value.slice(3) : value).split(".");
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Uint8Array.from(atob(iv), (c) => c.charCodeAt(0)) }, aes, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
    return new TextDecoder().decode(plain);
  } catch (error) { console.error("national id decrypt failed", error instanceof Error ? error.message : "unknown"); throw new Error("decrypt-failed"); }
}
// The hash is the uniqueness index for a national ID: it is compared against
// rows written years ago, so it keeps the original derivation. Moving it to the
// v2 key would stop every existing row from matching until a backfill runs, and
// that backfill needs the decryption key and an approved migration.
export async function hashId(value: string) {
  const { hmac } = await legacyKeySet();
  return b64(await crypto.subtle.sign("HMAC", hmac, encoder.encode(value)));
}
export function validNationalId(id: string) {
  if (!/^[23]\d{13}$/.test(id)) return false;
  const year = (id[0] === "2" ? 1900 : 2000) + Number(id.slice(1, 3));
  const month = Number(id.slice(3, 5)); const day = Number(id.slice(5, 7));
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day || date > new Date()) return false;
  return ["01","02","03","04","11","12","13","14","15","16","17","18","19","21","22","23","24","25","26","27","28","29","31","32","33","34","35","88"].includes(id.slice(7, 9));
}
// Supabase's edge sits behind Cloudflare, which sets cf-connecting-ip itself (a client-sent value is rejected)
// and overwrites any client x-forwarded-for. Verified against the deployed function. Never trust the first
// x-forwarded-for entry: callers can set it where no proxy rewrites it.
