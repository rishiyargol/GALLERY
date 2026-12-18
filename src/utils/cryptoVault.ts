const SECURITY_CONFIG_KEY = 'gallery_vault_security_v1';
const VERIFIER_PLAINTEXT = 'GALLERY_LOCAL_VAULT_VERIFIER_V1';
const BACKUP_MAGIC = new TextEncoder().encode('GLENC1'); // 6 bytes
const PBKDF2_ITERATIONS = 250000;

export interface VaultSecurityConfig {
  enabled: boolean;
  saltBase64: string;
  verifierIvBase64: string;
  verifierCipherBase64: string;
  updatedAt: number;
}

export interface EncryptedJsonEnvelope {
  v: 1;
  iv: string;
  data: string;
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  if (
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength
  ) {
    return bytes.buffer;
  }
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function blobToBytes(blob: Blob): Promise<Uint8Array> {
  const buffer = await blob.arrayBuffer();
  return new Uint8Array(buffer);
}

export function isWebCryptoAvailable(): boolean {
  return typeof window !== 'undefined' && Boolean(window.crypto?.subtle);
}

export function getVaultSecurityConfig(): VaultSecurityConfig | null {
  try {
    const raw = window.localStorage.getItem(SECURITY_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<VaultSecurityConfig>;
    if (
      !parsed.enabled ||
      !parsed.saltBase64 ||
      !parsed.verifierIvBase64 ||
      !parsed.verifierCipherBase64
    ) {
      return null;
    }
    return parsed as VaultSecurityConfig;
  } catch {
    return null;
  }
}

export function isVaultPassphraseEnabled(): boolean {
  return Boolean(getVaultSecurityConfig()?.enabled);
}

export function clearPassphraseConfig(): void {
  try {
    window.localStorage.removeItem(SECURITY_CONFIG_KEY);
  } catch {
    // ignore
  }
}

export async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  if (!isWebCryptoAvailable()) {
    throw new Error('Web Crypto API is unavailable in this browser context.');
  }
  const passBytes = new TextEncoder().encode(passphrase);
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(passBytes),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return await window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBytes(
  plainBytes: Uint8Array,
  key: CryptoKey
): Promise<{ iv: Uint8Array; cipher: Uint8Array }> {
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await window.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plainBytes)
  );
  return { iv, cipher: new Uint8Array(encrypted) };
}

export async function decryptBytes(
  cipherBytes: Uint8Array,
  iv: Uint8Array,
  key: CryptoKey
): Promise<Uint8Array> {
  const decrypted = await window.crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(cipherBytes)
  );
  return new Uint8Array(decrypted);
}

export async function setupPassphraseConfig(
  passphrase: string
): Promise<{ key: CryptoKey; config: VaultSecurityConfig }> {
  const trimmed = passphrase;
  if (trimmed.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveAesKey(trimmed, salt);
  const verifierBytes = new TextEncoder().encode(VERIFIER_PLAINTEXT);
  const { iv, cipher } = await encryptBytes(verifierBytes, key);

  const config: VaultSecurityConfig = {
    enabled: true,
    saltBase64: bytesToBase64(salt),
    verifierIvBase64: bytesToBase64(iv),
    verifierCipherBase64: bytesToBase64(cipher),
    updatedAt: Date.now(),
  };

  window.localStorage.setItem(SECURITY_CONFIG_KEY, JSON.stringify(config));
  return { key, config };
}

export async function verifyPassphrase(passphrase: string): Promise<CryptoKey | null> {
  const config = getVaultSecurityConfig();
  if (!config) return null;
  try {
    const salt = base64ToBytes(config.saltBase64);
    const iv = base64ToBytes(config.verifierIvBase64);
    const cipher = base64ToBytes(config.verifierCipherBase64);
    const key = await deriveAesKey(passphrase, salt);
    const decrypted = await decryptBytes(cipher, iv, key);
    const text = new TextDecoder().decode(decrypted);
    return text === VERIFIER_PLAINTEXT ? key : null;
  } catch {
    return null;
  }
}

export async function encryptJsonEnvelope(
  value: unknown,
  key: CryptoKey
): Promise<EncryptedJsonEnvelope> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const { iv, cipher } = await encryptBytes(bytes, key);
  return {
    v: 1,
    iv: bytesToBase64(iv),
    data: bytesToBase64(cipher),
  };
}

export async function decryptJsonEnvelope<T>(
  envelope: EncryptedJsonEnvelope,
  key: CryptoKey
): Promise<T> {
  const iv = base64ToBytes(envelope.iv);
  const cipher = base64ToBytes(envelope.data);
  const plain = await decryptBytes(cipher, iv, key);
  return JSON.parse(new TextDecoder().decode(plain)) as T;
}

export function isEncryptedJsonEnvelope(val: unknown): val is EncryptedJsonEnvelope {
  if (!val || typeof val !== 'object') return false;
  const candidate = val as Partial<EncryptedJsonEnvelope>;
  return candidate.v === 1 && typeof candidate.iv === 'string' && typeof candidate.data === 'string';
}

export async function encryptBlobWithIvHeader(
  blob: Blob,
  key: CryptoKey
): Promise<Uint8Array> {
  const plain = await blobToBytes(blob);
  const { iv, cipher } = await encryptBytes(plain, key);
  const out = new Uint8Array(12 + cipher.byteLength);
  out.set(iv, 0);
  out.set(cipher, 12);
  return out;
}

export async function decryptBlobWithIvHeader(
  packedBytes: Uint8Array,
  mimeType: string,
  key: CryptoKey
): Promise<Blob> {
  if (packedBytes.byteLength <= 12) {
    throw new Error('Encrypted blob payload is truncated.');
  }
  const iv = packedBytes.subarray(0, 12);
  const cipher = packedBytes.subarray(12);
  const plain = await decryptBytes(cipher, iv, key);
  return new Blob([toArrayBuffer(plain)], { type: mimeType || 'application/octet-stream' });
}

export async function createEncryptedBackupEnvelope(
  plainBytes: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveAesKey(passphrase, salt);
  const { iv, cipher } = await encryptBytes(plainBytes, key);
  const envelope = new Uint8Array(BACKUP_MAGIC.length + salt.length + iv.length + cipher.length);
  envelope.set(BACKUP_MAGIC, 0);
  envelope.set(salt, BACKUP_MAGIC.length);
  envelope.set(iv, BACKUP_MAGIC.length + salt.length);
  envelope.set(cipher, BACKUP_MAGIC.length + salt.length + iv.length);
  return envelope;
}

export function isEncryptedBackupEnvelope(bytes: Uint8Array): boolean {
  if (bytes.byteLength < BACKUP_MAGIC.length + 16 + 12 + 16) return false;
  for (let i = 0; i < BACKUP_MAGIC.length; i++) {
    if (bytes[i] !== BACKUP_MAGIC[i]) return false;
  }
  return true;
}

export async function decryptBackupEnvelope(
  envelopeBytes: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  if (!isEncryptedBackupEnvelope(envelopeBytes)) {
    throw new Error('Not a valid encrypted Gallery backup.');
  }
  const saltStart = BACKUP_MAGIC.length;
  const ivStart = saltStart + 16;
  const dataStart = ivStart + 12;
  const salt = envelopeBytes.subarray(saltStart, ivStart);
  const iv = envelopeBytes.subarray(ivStart, dataStart);
  const cipher = envelopeBytes.subarray(dataStart);
  const key = await deriveAesKey(passphrase, salt);
  return await decryptBytes(cipher, iv, key);
}
