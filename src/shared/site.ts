/** Where the game lives. Links that leave this computer always point here. */
export const SITE = 'https://unreadable-game.vercel.app';

/**
 * True in the copy for game sites such as itch.io, built with `npm run portal`. It runs inside a frame on somebody else's page,
 * so it has no world board, no second window and no offline copy, and its links open the real site in a new tab.
 */
export const PORTAL = import.meta.env.MODE === 'portal';
