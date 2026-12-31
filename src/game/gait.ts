/**
 * How a person runs, worked out from the ground up. The foot that stands on the walkway stays where it is while the body
 * passes over it, and the leg bends to fit. The leg in the air follows angles measured on real runners.
 *
 * The angles and the time on the ground follow T. F. Novacheck, "The biomechanics of running", Gait and Posture 7 (1998):
 * a knee that gives to 45 degrees after landing and folds to 90 in the air for a run, 105 to 130 for a sprint,
 * and a foot that leaves the ground at 39% of the stride in a run and 22% in a world class sprint.
 *
 * Angles are in radians. Lengths are in the runner's own units: a hip joint stands 1.67 above the ground.
 */

/** One leg: the thigh against a plumb line (forward is positive), the bend of the knee, and the foot against the shin (toes up is positive). */
export interface Leg { thigh: number; knee: number; ankle: number }

/** Metres in one world unit, for a runner of 1.75 m. */
const METRE = 0.636;
/** The runner is drawn a little smaller than the model. */
export const RUNNER_SIZE = 0.88;

const THIGH = Math.hypot(0.74, 0.06), SHIN = Math.hypot(0.74, 0.12);
/** The knee sits a little in front of a straight line and the ankle a little behind it. */
const KNEE_OFF = Math.atan2(0.06, 0.74), ANKLE_OFF = Math.atan2(-0.12, 0.74);
/** The sole, from the ankle joint: how far down it is, and how far forward the ball and the heel are. */
const SOLE = 0.19, BALL = 0.3, HEEL = -0.12;
/** The furthest a foot can travel while it stands. */
const SWEEP = 1.42;

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const soft = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const deg = Math.PI / 180;

/** Everything about a stride that depends on speed. */
export interface Pace {
  /** 0 is a run, 1 a full sprint. */
  sprint: number;
  /** World units covered by one stride, which is two steps. */
  stride: number;
  /** The part of a stride that each foot is on the ground. */
  stand: number;
}

/** Strides per second at a speed in metres per second. People lengthen their stride first, and turn their legs over faster last. */
const TURNOVER = [[0, 1.3], [3.2, 1.42], [5.2, 1.58], [7, 1.75], [9, 2.15], [11, 2.4]] as const;

/** `speed` is in world units per second. */
export function paceOf(speed: number): Pace {
  const v = Math.max(0, speed) * METRE;
  let i = 1;
  while (i < TURNOVER.length - 1 && TURNOVER[i]![0] < v) i++;
  const [v0, f0] = TURNOVER[i - 1]!, [v1, f1] = TURNOVER[i]!, often = mix(f0, f1, clamp((v - v0) / (v1 - v0)));
  // Too fast for any person. The legs turn over faster still, rather than let the feet slide.
  const stride = Math.max(1.6, Math.min(7.2, Math.max(0, speed) / often)), sprint = soft((v - 3) / 6);
  return { sprint, stride, stand: Math.min(mix(0.39, 0.22, sprint), (SWEEP * RUNNER_SIZE) / stride) };
}

/** Height of the hip joint above the ground: lowest over the standing foot, highest between two steps. */
export function hipHeight(t: number, p: Pace): number {
  return mix(1.55, 1.57, p.sprint) - mix(0.08, 0.06, p.sprint) * Math.cos((t - p.stand / 2) * Math.PI * 4);
}

/** The foot against the ground while it stands: it lands, lies flat, and rolls up over the ball. */
function sole(k: number, p: Pace): number {
  const land = mix(0.16, -0.1, p.sprint), push = mix(-0.95, -1.05, p.sprint);
  return land * (1 - soft(k / 0.22)) + push * clamp((k - 0.45) / 0.55) ** 1.7;
}

/** The leg while its foot stands. `t` runs from 0 to `stand`, and a little beyond on both sides. */
function standing(t: number, p: Pace): Leg {
  const k = t / p.stand, sweep = (p.stride * p.stand) / RUNNER_SIZE, turn = sole(k, p), c = Math.cos(turn), s = Math.sin(turn);
  // The point of the sole that touches the ground, and from there up to the ankle.
  const ball = sweep * 0.42 + 0.06 - sweep * k, toe = turn > 0 ? HEEL : BALL, touch = turn > 0 ? ball - BALL + HEEL : ball;
  const x = touch - toe * c - SOLE * s, y = SOLE * c - toe * s;
  return reach(x, hipHeight(t, p) - y, turn);
}

/** Bend the leg to put the ankle here, measured from the hip. */
function reach(x: number, high: number, turn: number): Leg {
  const far = Math.min((THIGH + SHIN) * 0.988, Math.hypot(x, high)), line = Math.atan2(x, high);
  const thigh = line + Math.acos((THIGH ** 2 + far ** 2 - SHIN ** 2) / (2 * THIGH * far)) - KNEE_OFF;
  const shin = line - Math.acos((SHIN ** 2 + far ** 2 - THIGH ** 2) / (2 * SHIN * far)) - ANKLE_OFF;
  return { thigh, knee: thigh - shin, ankle: turn - shin };
}

/** The leg in the air: part of the swing, thigh, knee and ankle. First for a run, then for a sprint. */
const RUN = [[0.26, -13, 70, -20], [0.5, 13, 92, -8], [0.76, 37, 62, 2], [0.92, 34, 28, 6]] as const;
const SPRINT = [[0.2, -14, 82, -24], [0.44, 24, 124, -10], [0.7, 64, 92, 4], [0.9, 48, 38, 4]] as const;
const JOINTS = ['thigh', 'knee', 'ankle'] as const;

/** One leg at any moment of its stride. It lands at 0. */
export function legAt(at: number, p: Pace): Leg {
  const t = at - Math.floor(at);
  if (t <= p.stand) return standing(t, p);
  // The swing starts and ends just as the standing leg does, in place and in speed.
  const tiny = 0.004, long = 1 - p.stand, off = standing(p.stand, p), offWas = standing(p.stand - tiny, p), on = standing(0, p), onNext = standing(tiny, p);
  const u = (t - p.stand) / long, times = [0, ...RUN.map((r, i) => mix(r[0], SPRINT[i]![0], p.sprint)), 1];
  let i = 0;
  while (i < times.length - 2 && times[i + 1]! < u) i++;
  const leg = {} as Leg;
  JOINTS.forEach((joint, j) => {
    const at = [off[joint], ...RUN.map((r, n) => mix(r[j + 1]!, SPRINT[n]![j + 1]!, p.sprint) * deg), on[joint]];
    // Muscles let go a little before the foot does, so the leg never snaps straight.
    const rate = (n: number) => n === 0 ? ((off[joint] - offWas[joint]) / tiny) * long * (joint === 'thigh' ? 0.8 : 0.3)
      : n === at.length - 1 ? ((onNext[joint] - on[joint]) / tiny) * long * (joint === 'thigh' ? 1 : 0.4)
        : (at[n + 1]! - at[n - 1]!) / (times[n + 1]! - times[n - 1]!);
    const wide = times[i + 1]! - times[i]!, k = (u - times[i]!) / wide;
    leg[joint] = (2 * k ** 3 - 3 * k ** 2 + 1) * at[i]! + (k ** 3 - 2 * k ** 2 + k) * rate(i) * wide + (3 * k ** 2 - 2 * k ** 3) * at[i + 1]! + (k ** 3 - k ** 2) * rate(i + 1) * wide;
  });
  return leg;
}

/** Where the ball of the foot is, from the hip joint: forward, and above the ground when the hip is at its height. */
export function footOf(leg: Leg, hip: number): { x: number; ball: number; heel: number } {
  const shin = leg.thigh - leg.knee, foot = shin + leg.ankle;
  const x = THIGH * Math.sin(leg.thigh + KNEE_OFF) + SHIN * Math.sin(shin + ANKLE_OFF), y = hip - THIGH * Math.cos(leg.thigh + KNEE_OFF) - SHIN * Math.cos(shin + ANKLE_OFF);
  return { x: x + BALL * Math.cos(foot) + SOLE * Math.sin(foot), ball: y + BALL * Math.sin(foot) - SOLE * Math.cos(foot), heel: y + HEEL * Math.sin(foot) - SOLE * Math.cos(foot) };
}

/** A little give in both knees while catching breath. */
export const STANDING_HIP = 1.62;

/** Lift clear for the last step. Once flat, each foot stays put as the last bit of road passes underneath. */
export function plant(leg: Leg, hip: number, remaining: number, rest: number): Leg {
  const foot = footOf(leg, hip);
  const turn = (leg.thigh - leg.knee + leg.ankle) * (1 - rest);
  const ball = mix(foot.x, Math.min(0.58, BALL - 0.06 + remaining / RUNNER_SIZE), rest);
  const lift = Math.min(foot.ball, foot.heel) * (1 - rest) + 0.32 * rest * (1 - rest);
  const x = ball - BALL * Math.cos(turn) - SOLE * Math.sin(turn);
  const y = SOLE * Math.cos(turn) - (turn > 0 ? HEEL : BALL) * Math.sin(turn) + lift;
  return reach(x, mix(hip, STANDING_HIP, rest) - y, turn);
}

/** In the giant's fist the legs kick for this long, and have given up after that much more. */
const FIGHT = 0.5, GIVE_UP = 0.55;

/** 1 while the runner still fights the fist, 0 once they only hang in it. A normal grab throws them before they tire. */
export const fightOf = (caught: number): number => 1 - soft((caught - FIGHT) / GIVE_UP);
