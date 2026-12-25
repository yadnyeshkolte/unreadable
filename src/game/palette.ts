/** Shared colours are kept in step with the custom properties in `src/shared/base.css`. */
export const C = {
  ink: 0x150b3d,
  paper: 0xffffff,
  marker: 0xff2e74,
  coin: 0xffd21f,
  coinShade: 0xff8a00,
  skin: 0xffc79e,
  skinShade: 0xf0786a,
  cobalt: 0x2f49ff,
  cobaltShade: 0x1c1f9e,
} as const;

/** The look of the arena. A run moves from day, through golden hour, to a floodlit finale. */
export interface Mood {
  high: number; low: number; ray: number;
  court: number; courtShade: number; line: number;
  wall: number; wallShade: number; trim: number;
  stand: number; tint: number; lamps: number;
}

export const MOODS: readonly Mood[] = [
  { high: 0x14a9ff, low: 0xb8f1ff, ray: 0xffffff, court: 0xff7a2b, courtShade: 0xd93a2b, line: 0xffffff, wall: 0x2f49ff, wallShade: 0x1c1f9e, trim: 0xffd21f, stand: 0x3b2bb8, tint: 0xffffff, lamps: 0 },
  { high: 0xff9a1a, low: 0xffe65c, ray: 0xfff6c4, court: 0xff5b3a, courtShade: 0xb81f55, line: 0xfff3c9, wall: 0x6a2be0, wallShade: 0x3a1596, trim: 0xffffff, stand: 0x7a1f8f, tint: 0xfff1dc, lamps: 0 },
  { high: 0x1d0f6e, low: 0x5a2be0, ray: 0x7f5cff, court: 0x4a35e8, courtShade: 0x1f1080, line: 0xffffff, wall: 0xffc814, wallShade: 0xe0621a, trim: 0xff2e74, stand: 0x1f0f66, tint: 0xeeeaff, lamps: 1 },
];
