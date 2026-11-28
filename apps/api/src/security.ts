import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthContext } from './db.js';

function scryptAsync(
  password: string,
  salt: Buffer,
  length: number,
  options: { N: number; r: number; p: number; maxmem: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, length, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}
const SCRYPT_N = 1 << 17;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 256 * 1024 * 1024;
const MAX_CONCURRENT_HASHES = 2;
let activeHashes = 0;
const waiters: Array<() => void> = [];
async function acquireHashSlot(): Promise<void> {
  if (activeHashes < MAX_CONCURRENT_HASHES) {
    activeHashes++;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
}
function releaseHashSlot(): void {
  const next = waiters.shift();
  if (next) next();
  else activeHashes--;
}
export async function hashPassword(password: string): Promise<string> {
  await acquireHashSlot();
  try {
    const salt = randomBytes(16);
    const key = await scryptAsync(password, salt, 64, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
      maxmem: SCRYPT_MAXMEM,
    });
    return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64url')}$${key.toString('base64url')}`;
  } finally {
    releaseHashSlot();
  }
}
export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const [algorithm, nText, rText, pText, saltText, keyText] = encoded.split('$');
  if (algorithm !== 'scrypt' || !nText || !rText || !pText || !saltText || !keyText) return false;
  const N = Number(nText),
    r = Number(rText),
    p = Number(pText);
  if (N < 2 || N > SCRYPT_N || (N & (N - 1)) !== 0 || r < 1 || r > 16 || p < 1 || p > 4)
    return false;
  const salt = Buffer.from(saltText, 'base64url');
  const expected = Buffer.from(keyText, 'base64url');
  if (salt.length !== 16 || expected.length !== 64) return false;
  await acquireHashSlot();
  try {
    const actual = await scryptAsync(password, salt, expected.length, {
      N,
      r,
      p,
      maxmem: SCRYPT_MAXMEM,
    });
    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  } finally {
    releaseHashSlot();
  }
}
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
export function opaqueToken(): string {
  return randomBytes(32).toString('base64url');
}
const issuer = process.env.JWT_ISSUER ?? 'https://api.subtrackers.local';
const audience = process.env.JWT_AUDIENCE ?? 'subtrackers-mobile';
function accessKeys(): { activeKid: string; keys: Map<string, Uint8Array> } {
  const activeKid = process.env.JWT_ACTIVE_KID ?? 'local-v1';
  const keys = new Map<string, Uint8Array>();
  const raw = process.env.JWT_ACCESS_KEYS_JSON;
  if (raw) {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      throw new Error('JWT_ACCESS_KEYS_JSON must be an object keyed by kid');
    for (const [kid, value] of Object.entries(parsed)) {
      if (!kid || typeof value !== 'string' || value.length < 32)
        throw new Error('Each access signing key must have a kid and at least 32 characters');
      keys.set(kid, new TextEncoder().encode(value));
    }
  } else {
    const value = process.env.JWT_ACCESS_SECRET;
    if (value && value.length >= 32) keys.set(activeKid, new TextEncoder().encode(value));
  }
  if (!keys.has(activeKid)) throw new Error('Active JWT access key is not configured');
  return { activeKid, keys };
}
export async function signAccessToken(context: AuthContext): Promise<string> {
  const { activeKid, keys } = accessKeys();
  const secret = keys.get(activeKid);
  if (!secret) throw new Error('Active JWT access key is not configured');
  return new SignJWT({
    wid: context.workspaceId,
    ...(context.familyId ? { fid: context.familyId } : {}),
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT', kid: activeKid })
    .setSubject(context.userId)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(secret);
}
export async function verifyAccessToken(token: string): Promise<AuthContext> {
  const { keys } = accessKeys();
  const protectedHeader = JSON.parse(
    new TextDecoder().decode(Buffer.from(token.split('.')[0] ?? '', 'base64url')),
  ) as { kid?: unknown };
  if (typeof protectedHeader.kid !== 'string') throw new Error('Invalid access token');
  const secret = keys.get(protectedHeader.kid);
  if (!secret) throw new Error('Invalid access token');
  const result = await jwtVerify(token, secret, {
    algorithms: ['HS256'],
    issuer,
    audience,
    maxTokenAge: '10m',
  });
  if (
    result.protectedHeader.kid !== protectedHeader.kid ||
    typeof result.payload.sub !== 'string' ||
    typeof result.payload.wid !== 'string'
  ) {
    throw new Error('Invalid access token');
  }
  return {
    userId: result.payload.sub,
    workspaceId: result.payload.wid,
    email: '',
    ...(typeof result.payload.fid === 'string' ? { familyId: result.payload.fid } : {}),
  };
}
