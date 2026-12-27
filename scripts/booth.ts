/** Runs the built game on a booth computer. Needs no internet once the project is built. */
import { serveGame } from './server.ts';

const { url } = await serveGame(Number(process.argv[2] ?? 4173));
console.log(`Game:         ${url}/?booth   (the next visitor always starts clean)\nCrowd screen: ${url}/crowd.html   (open it in the same browser, on the second monitor)\n\nPress Ctrl+C to stop.`);
