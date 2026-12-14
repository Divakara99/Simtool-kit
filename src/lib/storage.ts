import { supabase } from './supabase';

const BUCKET = 'chat-media';
const SIGNED_URL_TTL = 60 * 60 * 24 * 365; // 1 year

const cache = new Map<string, Promise<string>>();

async function signed(path: string): Promise<string> {
  const res = await supabase.storage.from(BUCKET).createSignedUrl(path, SIGNED_URL_TTL);
  return res.data?.signedUrl ?? path;
}

/**
 * `messages.media_url` stores the storage *path* (private bucket).
 * Resolve it to a long-lived signed URL (memoized for the session).
 */
export function signUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (!cache.has(path)) cache.set(path, signed(path).catch(() => path));
  return path; // callers that need the final URL use useMediaUrl() / signUrlAsync()
}

export async function signUrlAsync(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (!cache.has(path)) cache.set(path, signed(path).catch(() => path));
  try {
    const pending = cache.get(path);
    return pending ? await pending : path;
  } catch {
    return path;
  }
}

/** Upload a blob to the private chat-media bucket; returns the storage path. */
export async function uploadMedia(
  chatId: string,
  file: Blob,
  opts: { ext: string; prefix?: string } = { ext: 'bin' },
): Promise<string> {
  const folder = opts.prefix ?? chatId;
  const path = `${folder}/${crypto.randomUUID()}.${opts.ext.replace(/^\.+/, '')}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) throw new Error(error.message);
  return path;
}

/** Best-effort cleanup when a send fails after upload. */
export async function removeMedia(path: string): Promise<void> {
  try {
    await supabase.storage.from(BUCKET).remove([path]);
  } catch {
    /* ignore */
  }
}
