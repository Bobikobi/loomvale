/**
 * The relay token: the API seals it, the relay opens it with the shared secret and needs no database. It carries
 * everything the relay may say about a player, so no string from a client is ever passed on.
 *
 * It is encrypted as well as authenticated (AES-256-GCM): the player's phone carries it, and it holds other
 * accounts' ids in the block list, those who blocked the player among them.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export interface TokenClaims {
  v: 1;
  /** the account: never sent to another player */
  acc: string;
  wld: string;
  /** milliseconds since 1970: when it was sealed, and when it dies */
  iat: number;
  exp: number;
  /** the tile the kernel has the player on */
  at: [number, number];
  /** absent: the figure has no name over its head */
  name?: string;
  spr: number;
  look: number;
  /** worn looks */
  worn: number[];
  /** the player's own fire burns */
  fire: boolean;
  /** accounts this one has blocked or is blocked by */
  blk: string[];
}

const DOMAIN = 'loomvale-live-v1.';
export const NAME_BYTES = 32;
export const WORN_MAX = 8;
export const BLOCKS_MAX = 512;
/** No tile lies further out than this, so a chunk fits its 16 bits. */
export const COORD_MAX = 1_000_000;

const IV_BYTES = 12;
const TAG_BYTES = 16;
const key = (secret: string): Buffer => createHash('sha256').update(DOMAIN + secret).digest();

export function signToken(secret: string, claims: TokenClaims): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key(secret), iv, { authTagLength: TAG_BYTES });
  const sealed = Buffer.concat([cipher.update(JSON.stringify(claims), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, sealed, cipher.getAuthTag()]).toString('base64url');
}

/** The text sealed in a token under this secret, or `undefined` when a byte of it is not as it was sealed. */
function unseal(secret: string, token: string): string | undefined {
  const bytes = Buffer.from(token, 'base64url');
  if (bytes.length <= IV_BYTES + TAG_BYTES) return undefined;
  const open = createDecipheriv('aes-256-gcm', key(secret), bytes.subarray(0, IV_BYTES), { authTagLength: TAG_BYTES });
  open.setAuthTag(bytes.subarray(-TAG_BYTES));
  try {
    return Buffer.concat([open.update(bytes.subarray(IV_BYTES, -TAG_BYTES)), open.final()]).toString('utf8');
  } catch {
    return undefined;
  }
}

const uint = (v: unknown, max: number): v is number => Number.isSafeInteger(v) && (v as number) >= 0 && (v as number) <= max;
export const isCoord = (v: unknown): v is number => Number.isSafeInteger(v) && Math.abs(v as number) <= COORD_MAX;
export const isTile = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(isCoord);
export const isAccounts = (v: unknown): v is string[] => Array.isArray(v) && v.length <= BLOCKS_MAX && v.every((a) => typeof a === 'string');

function isClaims(c: unknown): c is TokenClaims {
  if (typeof c !== 'object' || c === null) return false;
  const t = c as Record<string, unknown>;
  return (
    t.v === 1 && typeof t.acc === 'string' && t.acc !== '' && typeof t.wld === 'string' && Number.isSafeInteger(t.iat) && Number.isSafeInteger(t.exp) && isTile(t.at) &&
    (t.name === undefined || (typeof t.name === 'string' && Buffer.byteLength(t.name) <= NAME_BYTES)) &&
    uint(t.spr, 0xffff) && uint(t.look, 0xff) && Array.isArray(t.worn) && t.worn.length <= WORN_MAX && t.worn.every((w) => uint(w, 0xffff)) &&
    typeof t.fire === 'boolean' && isAccounts(t.blk)
  );
}

/** What tells one sealed token from another: its nonce, read from the bytes, so a second spelling is the same token. */
export const tokenId = (token: string): string => Buffer.from(token, 'base64url').subarray(0, IV_BYTES).toString('hex');

/** The claims of a token that this secret sealed, for this world, still alive and not claiming too long a life. */
export function readToken(secret: string, world: string, now: number, maxTokenMs: number, token: string): TokenClaims | undefined {
  const text = unseal(secret, token);
  if (text === undefined) return undefined;
  let claims: unknown;
  try {
    claims = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isClaims(claims) || claims.wld !== world || claims.exp <= now || claims.exp - now > maxTokenMs) return undefined;
  return claims;
}
