// Browser side of src-tauri/src/crypto.rs: Argon2id key derivation + XChaCha20-Poly1305,
// framed as `LLE1` ‖ 24-byte nonce ‖ ciphertext+tag. Must stay byte-compatible with the desktop.
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { argon2id } from "hash-wasm";

const MAGIC = new Uint8Array([0x4c, 0x4c, 0x45, 0x31]); // "LLE1"
const CHECK = new TextEncoder().encode("local-lib-encryption-check");

export interface CryptoHeader { v: number; kdf: string; salt: string; m_kib: number; t: number; p: number; check: string }
export type Key = Uint8Array;

const b64decode = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64encode = (b: Uint8Array) => { let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s); };

export async function derive(passphrase: string, salt: Uint8Array, m_kib: number, t: number, p: number): Promise<Key> {
  return argon2id({ password: passphrase, salt, memorySize: m_kib, iterations: t, parallelism: p, hashLength: 32, outputType: "binary" });
}

export function isSealed(data: Uint8Array) {
  return data.length >= 4 && MAGIC.every((b, i) => data[i] === b);
}

export function seal(key: Key, plain: Uint8Array): Uint8Array {
  const nonce = crypto.getRandomValues(new Uint8Array(24));
  const ct = xchacha20poly1305(key, nonce).encrypt(plain);
  const out = new Uint8Array(4 + 24 + ct.length);
  out.set(MAGIC, 0);
  out.set(nonce, 4);
  out.set(ct, 28);
  return out;
}

export function open(key: Key, data: Uint8Array): Uint8Array {
  if (data.length < 28 || !isSealed(data)) throw new Error("This file isn't encrypted with Local Lib (or encryption was turned on elsewhere).");
  try {
    return xchacha20poly1305(key, data.subarray(4, 28)).decrypt(data.subarray(28));
  } catch {
    throw new Error("Wrong encryption passphrase, or the file is damaged.");
  }
}

/** Derive the key from `sync/crypto.json` and verify the passphrase against its check value. */
export async function unlock(h: CryptoHeader, passphrase: string): Promise<Key> {
  if (h.kdf !== "argon2id") throw new Error(`Unsupported key derivation: ${h.kdf}`);
  const key = await derive(passphrase, b64decode(h.salt), h.m_kib, h.t, h.p);
  let ok = false;
  try { const c = open(key, b64decode(h.check)); ok = c.length === CHECK.length && c.every((b, i) => b === CHECK[i]); } catch { ok = false; }
  if (!ok) throw new Error("Wrong encryption passphrase.");
  return key;
}
