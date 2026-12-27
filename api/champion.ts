import { answer, blobStore } from '../src/online/blobStore.ts';
import { champion } from '../src/online/server.ts';

export default { fetch: (request: Request) => answer(() => champion(request, blobStore())) };
