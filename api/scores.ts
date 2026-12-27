import { answer, blobStore } from '../src/online/blobStore.ts';
import { scores } from '../src/online/server.ts';

export default { fetch: (request: Request) => answer(() => scores(request, blobStore())) };
