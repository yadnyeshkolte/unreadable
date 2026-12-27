import { LEVEL_IDS, type Gate, type Level, type Outcome } from '../engine/types.ts';
import type { Look } from './looks.ts';

/**
 * What the game window tells the crowd screen. There is deliberately no message that carries
 * the scout's guess before the player has chosen, so a friend at the booth cannot shout it out.
 */
export type CrowdMessage =
  | { type: 'idle' }
  | { type: 'start' }
  | { type: 'open'; round: number; coin: Gate; big: boolean; sureness: number; watching: string; look: Look; points: number; streak: number }
  | { type: 'reveal'; round: number; choice: Gate | null; guess: Gate; outcome: Outcome; reason: string; points: number; streak: number }
  | { type: 'finish'; points: number; verdict: string; read: number; caught: number; choices: number; habit: string | null }
  | { type: 'board' };

/** Every message says which of the three games it is about. */
export type Told = CrowdMessage & { level: Level };

const NAME = 'unreadable';

export function crowdSender(space = ''): (m: Told) => void {
  if (!('BroadcastChannel' in globalThis)) return () => {};
  const channel = new BroadcastChannel(NAME + space);
  return (m) => channel.postMessage(m);
}

/** A game window left open since before there were three games says nothing about which one it is. That was the castle. */
export function onCrowdMessage(listen: (m: Told) => void, space = ''): void {
  if (!('BroadcastChannel' in globalThis)) return;
  new BroadcastChannel(NAME + space).onmessage = (e: MessageEvent<Told>) => listen(LEVEL_IDS.includes(e.data.level) ? e.data : { ...e.data, level: 'castle' });
}
