/**
 * Pure, testable hand-pose classifier for the 6-gesture system.
 * Input: 21 MediaPipe hand landmarks (normalized image coords, y down).
 * Output: one of the discrete hand SHAPES. Motion states (still / swiping) are
 * derived separately from the trajectory in the tracker.
 *
 * Finger "extension" is measured as a continuous score in [0, 1] instead of a
 * single boolean, so half-curled fingers and foreshortened (pointing-at-camera)
 * index fingers are handled gracefully.
 */

export type Landmark = { x: number; y: number; z?: number };

export type HandShape =
  | 'none'
  | 'fingers_together'
  | 'five_spread'
  | 'one_finger'
  | 'three_pinch'
  | 'fist'
  | 'other';

export type ShapeFeatures = {
  extended: [boolean, boolean, boolean, boolean, boolean]; // thumb, index, middle, ring, pinky
  /** continuous extension score 0 (curled) .. 1 (straight) for index, middle, ring, pinky */
  scores: [number, number, number, number];
  extendedCount: number;
  /** mean gap between neighbouring fingertips of index..pinky, in palm-lengths */
  fingerGap: number;
  thumbSpread: number;
  pinchTri: number;
  scale: number;
};

const dist = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * MediaPipe normalizes x by the frame width and y by the frame height, so on a 4:3
 * camera frame horizontal distances are shrunk relative to vertical ones. Gaps between
 * neighbouring fingertips are mostly horizontal when the hand is upright, which made an
 * open (five-spread) palm measure like fingers held together. Pass the frame aspect
 * (videoWidth / videoHeight) to measure in isotropic units. aspect = 1 keeps raw coords.
 */
export function correctAspect(lm: Landmark[], aspect: number): Landmark[] {
  if (!lm || !Number.isFinite(aspect) || aspect <= 0 || Math.abs(aspect - 1) < 1e-3) return lm;
  return lm.map((p) => ({ x: p.x * aspect, y: p.y, z: p.z }));
}

export function handFeatures(lm: Landmark[]): ShapeFeatures | null {
  if (!lm || lm.length < 21) return null;
  const wrist = lm[0];
  const palm = lm[9];
  const scale = Math.max(dist(wrist, palm), 1e-4);

  // ratio tip-to-wrist / pip-to-wrist: ~1.35 straight, ~0.65 fully curled.
  const ratio = (tip: number, pip: number) => dist(lm[tip], wrist) / Math.max(dist(lm[pip], wrist), 1e-4);
  const score = (tip: number, pip: number) => clamp01((ratio(tip, pip) - 0.86) / 0.34);
  // tip distance from its MCP relative to palm size: straight finger ~1.0+, curled ~0.2
  const reach = (tip: number, mcp: number) => dist(lm[tip], lm[mcp]) / scale;

  const sIndex = Math.max(score(8, 6), clamp01((reach(8, 5) - 0.45) / 0.5));
  const sMiddle = Math.max(score(12, 10), clamp01((reach(12, 9) - 0.45) / 0.5));
  const sRing = Math.max(score(16, 14), clamp01((reach(16, 13) - 0.45) / 0.5));
  const sPinky = Math.max(score(20, 18), clamp01((reach(20, 17) - 0.45) / 0.5));

  const index = sIndex >= 0.5;
  const middle = sMiddle >= 0.5;
  const ring = sRing >= 0.5;
  const pinky = sPinky >= 0.5;
  const thumb = dist(lm[4], lm[17]) > dist(lm[2], lm[17]) * 1.12 && dist(lm[4], lm[5]) > scale * 0.55;

  const gaps = [dist(lm[8], lm[12]), dist(lm[12], lm[16]), dist(lm[16], lm[20])];
  const fingerGap = (gaps[0] + gaps[1] + gaps[2]) / 3 / scale;
  const thumbSpread = dist(lm[4], lm[8]) / scale;
  const pinchTri = (dist(lm[4], lm[8]) + dist(lm[4], lm[12]) + dist(lm[8], lm[12])) / 3 / scale;
  const extended = [thumb, index, middle, ring, pinky] as ShapeFeatures['extended'];
  return {
    extended,
    scores: [sIndex, sMiddle, sRing, sPinky],
    extendedCount: extended.filter(Boolean).length,
    fingerGap,
    thumbSpread,
    pinchTri,
    scale,
  };
}

// Thresholds in isotropic (aspect-corrected) palm-lengths. On real camera frames an
// upright open palm measures ~0.46-0.48 and fingers held together ~0.32-0.39.
export const TOGETHER_GAP_MAX = 0.41;
export const SPREAD_GAP_MIN = 0.43;
export const THREE_PINCH_MAX = 0.42;
// Angle (degrees) between the index finger direction (MCP 5 -> tip 8) and the pinky
// direction (MCP 17 -> tip 20). Fingertip gaps shrink when an open hand is turned or
// foreshortened (a sideways open palm measured 0.32 palm-lengths, below fingers held
// together at ~0.33-0.36), but the fan between the outer fingers stays wide:
// open palms ~26-29 deg, fingers held together ~0-3 deg on the camera samples.
export const SPREAD_FAN_MIN_DEG = 14;

export function fingerFanDeg(lm: Landmark[]): number {
  const dir = (mcp: number, tip: number) => Math.atan2(lm[tip].y - lm[mcp].y, lm[tip].x - lm[mcp].x);
  let d = Math.abs(dir(5, 8) - dir(17, 20)) * (180 / Math.PI);
  if (d > 180) d = 360 - d;
  return d;
}

export function classifyHandShape(lm: Landmark[], aspect = 1): HandShape {
  const c = correctAspect(lm, aspect);
  const f = handFeatures(c);
  if (!f) return 'none';
  const [sIndex, sMiddle, sRing, sPinky] = f.scores;

  // Three-finger pinch: thumb, index and middle tips meet tightly (checked before fist/point).
  const pinch = f.pinchTri < THREE_PINCH_MAX;

  // Closed fist: all four fingers curled.
  if (sIndex < 0.35 && sMiddle < 0.35 && sRing < 0.35 && sPinky < 0.35) return 'fist';

  if (pinch && sRing < 0.75) return 'three_pinch';
  if (pinch && sIndex > 0.3) return 'three_pinch';

  // One finger pointing: index clearly extended, ring + pinky curled, and the middle
  // finger clearly curled OR significantly less extended than the index (not a V sign).
  // The thumb may be relaxed / slightly extended: it is ignored here.
  const indexUp = sIndex >= 0.55;
  const ringCurled = sRing < 0.5;
  const pinkyCurled = sPinky < 0.5;
  const middleDown = sMiddle < 0.5 || sMiddle < sIndex - 0.3;
  if (indexUp && ringCurled && pinkyCurled && middleDown) return 'one_finger';

  const fourExtended = sIndex >= 0.5 && sMiddle >= 0.5 && sRing >= 0.5 && sPinky >= 0.5;
  if (fourExtended) {
    if (fingerFanDeg(c) >= SPREAD_FAN_MIN_DEG) return 'five_spread';
    if (f.fingerGap >= SPREAD_GAP_MIN && f.thumbSpread >= 0.6) return 'five_spread';
    if (f.fingerGap < TOGETHER_GAP_MAX) return 'fingers_together';
    return f.fingerGap < (TOGETHER_GAP_MAX + SPREAD_GAP_MIN) / 2 ? 'fingers_together' : 'five_spread';
  }

  // index curled, others partly curled -> treat as fist-ish
  if (sIndex < 0.5 && sRing < 0.5 && sPinky < 0.5) return 'fist';

  return 'other';
}

export const SHAPE_LABEL: Record<HandShape, string> = {
  none: '未检测到手部',
  fingers_together: '并拢',
  five_spread: '五指张开',
  one_finger: '单指',
  three_pinch: '三指捏合',
  fist: '握拳',
  other: '手部',
};
