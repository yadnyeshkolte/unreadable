import { LEVELS } from '../engine/config.ts';
import type { Level } from '../engine/types.ts';

/** What each of the three games is called and how it introduces itself. */
export interface Theme {
  name: string;
  difficulty: string;
  /** What a grab costs, in the fewest words. */
  stakes: string;
  /** The hunter's first words on the title. */
  dare: string;
}

export const THEMES: Record<Level, Theme> = {
  castle: { name: 'The Castle', difficulty: 'Easy', stakes: `A grab costs ${LEVELS.castle.penaltySeconds} seconds`, dare: "I'm reading your mind to catch you. Take the gate I don't expect!" },
  heist: { name: 'The Heist', difficulty: 'Moderate', stakes: `Less time, and a grab costs ${LEVELS.heist.penaltySeconds} seconds`, dare: "Stop, thief! I'm reading your mind. Take the gate I don't expect!" },
  storm: { name: 'The Storm', difficulty: 'Hardest', stakes: 'One grab ends the run', dare: "I'm reading your mind, and I only need to be right once." },
};
