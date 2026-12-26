/** Shared colours are kept in step with the custom properties in `src/shared/base.css`. */
export const C = {
  ink: 0x120f26,
  paper: 0xfff3d9,
  /** Scarf red. It belongs to the ninja, and to the moment you are caught. */
  marker: 0xf0343f,
  markerShade: 0x8c1238,
  coin: 0xffc43d,
  coinShade: 0xc4661c,
  /** The empty armour's hand is moonlight, not skin. */
  ghost: 0xeaf1ff,
  ghostShade: 0x7d8bd8,
  iron: 0x3d3b6b,
  ironShade: 0x15112e,
  ember: 0xffd98a,
} as const;

/** The look of one part of the night. A run goes from moonrise, through the violet hour, to the castle on fire. */
export interface Mood {
  high: number; low: number; moon: number;
  court: number; courtShade: number;
  wall: number; wallShade: number; trim: number;
  stand: number; tint: number; rim: number; far: number;
  /** 0 is drifting petals, 1 is sparks. */
  fire: number;
}

export const MOODS: readonly Mood[] = [
  { high: 0x0d3a86, low: 0xa8e0e2, moon: 0xfff6dc, court: 0xcf9670, courtShade: 0x4d3a6c, wall: 0x4a4686, wallShade: 0x1b1740, trim: 0x5f79b8, stand: 0x2b3a78, tint: 0xeaf2ff, rim: 0xc4f4ff, far: 0x2c5f9c, fire: 0 },
  { high: 0x33177e, low: 0xffa8bd, moon: 0xfff0e0, court: 0xc07c7c, courtShade: 0x55256e, wall: 0x5a3a86, wallShade: 0x241044, trim: 0x8a62b8, stand: 0x44267a, tint: 0xffeef4, rim: 0xffd3e6, far: 0x7a3f9c, fire: 0.25 },
  { high: 0x2a0b3a, low: 0xff7a35, moon: 0xffe09a, court: 0xc96a4a, courtShade: 0x5a1846, wall: 0x5b2c56, wallShade: 0x220a2c, trim: 0x9a4a5a, stand: 0x45143f, tint: 0xffe6d2, rim: 0xffc070, far: 0x8a2440, fire: 1 },
];
