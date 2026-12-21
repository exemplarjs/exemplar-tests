import { createHash } from 'node:crypto';
import { MILLISECONDS_PER_SECOND } from './numbers.ts';

/** How many times a download is retried when the server asks it to slow down. */
const MAX_RETRIES = 20;

/** How long to wait before a retry when the server does not say. */
const DEFAULT_RETRY_SECONDS = 30;

/** HTTP statuses that ask a client to come back later: too many requests, and service unavailable. */
const TOO_MANY_REQUESTS = 429;
const SERVICE_UNAVAILABLE = 503;
const RETRYABLE_STATUSES = new Set([TOO_MANY_REQUESTS, SERVICE_UNAVAILABLE]);

/** Returns the SHA-256 of some bytes or text, in hex. */
export function sha256(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** Downloads one URL, waiting as the server asks and trying again when it answers 429 or 503; `attempt` counts the retries. */
export async function download(url: string, attempt = 0): Promise<Uint8Array> {
  const response = await fetch(url);
  if (response.ok) return new Uint8Array(await response.arrayBuffer());
  if (!RETRYABLE_STATUSES.has(response.status) || attempt === MAX_RETRIES) {
    throw new Error(`GET ${url} failed: ${response.status} ${response.statusText}`);
  }
  const seconds = Number(response.headers.get('retry-after') ?? '') || DEFAULT_RETRY_SECONDS;
  await new Promise((resolve) => setTimeout(resolve, seconds * MILLISECONDS_PER_SECOND));
  return download(url, attempt + 1);
}
