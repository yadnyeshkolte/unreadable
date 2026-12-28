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
  castle: { name: 'The Castle', difficulty: 'Easy', stakes: `A grab costs ${LEVELS.castle.penaltySeconds} seconds`, dare: "I guess which gate you'll take. If I'm right, I grab you!" },
  heist: { name: 'The Heist', difficulty: 'Moderate', stakes: `Less time, and a grab costs ${LEVELS.heist.penaltySeconds} seconds`, dare: "Stop, thief! I guess which gate you'll take, and grab you there!" },
  storm: { name: 'The Storm', difficulty: 'Hardest', stakes: 'One grab ends the run', dare: "I guess which gate you'll take. I only need to be right once." },
};
