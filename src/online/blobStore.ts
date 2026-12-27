import { BlobPreconditionFailedError, get, put } from '@vercel/blob';
import { Conflict, type Store } from './server.ts';
import type { Stored } from './world.ts';

/** The board as one small private file. Previews have a file of their own, so a test never reaches the real board. */
export function blobStore(): Store | null {
  if (!process.env['BLOB_STORE_ID'] && !process.env['BLOB_READ_WRITE_TOKEN']) return null;
  const path = `world-${process.env['VERCEL_ENV'] ?? 'development'}.json`;
  return {
    async load() {
      // Straight from the store: a copy that is a minute old would make every save fail.
      const file = await get(path, { access: 'private', useCache: false });
      if (!file || file.statusCode !== 200) return { world: null, tag: null };
      return { world: await new Response(file.stream).json() as Stored, tag: file.blob.etag };
    },
    async save(world, tag) {
      try {
        await put(path, JSON.stringify(world), { access: 'private', contentType: 'application/json', ...(tag ? { allowOverwrite: true, ifMatch: tag } : {}) });
      } catch (e) {
        // With no tag this was to be the first file, so an error means that somebody else has just made it.
        if (e instanceof BlobPreconditionFailedError || !tag) throw new Conflict('saved by somebody else', { cause: e });
        throw e;
      }
    },
  };
}

/** The game must never wait for this or stop because of it, so any trouble is one plain answer. */
export async function answer(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (e) {
    console.error('world board:', e instanceof Error ? e.message : e);
    return Response.json({ why: 'the world board is resting' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
