/**
 * Pure, testable hand-pose classifier for the 6-gesture system.
 * Input: 21 MediaPipe hand landmarks (normalized image coords, y down).
 * Output: one of the discrete hand SHAPES. Motion states (still / swiping) are
 * derived separately from the palm trajectory in the tracker.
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
  extendedCount: number;
  /** mean gap between neighbouring fingertips of index..pinky, in palm-lengths */
  fingerGap: number;
  /** mean distance thumb-tip->index-tip etc. */
  thumbSpread: number;
  pinchTri: number;
  scale: number;
};

const dist = (a: Landmark, b: Landmark) => Math.hypot(a.x - b.x, a.y - b.y);

export function handFeatures(lm: Landmark[]): ShapeFeatures | null {
  if (!lm || lm.length < 21) return null;
  const wrist = lm[0];
  const palm = lm[9];
  const scale = Math.max(dist(wrist, palm), 1e-4);

  // A finger is extended when its tip is clearly farther from the wrist than its PIP joint.
  const ext = (tip: number, pip: number) => dist(lm[tip], wrist) > dist(lm[pip], wrist) * 1.12;
  const index = ext(8, 6);
  const middle = ext(12, 10);
  const ring = ext(16, 14);
  const pinky = ext(20, 18);
  // Thumb: tip far from the pinky MCP (17) and from index MCP (5) relative to its own MCP.
  const thumb =
    dist(lm[4], lm[17]) > dist(lm[2], lm[17]) * 1.12 && dist(lm[4], lm[5]) > scale * 0.55;

  const gaps = [dist(lm[8], lm[12]), dist(lm[12], lm[16]), dist(lm[16], lm[20])];
  const fingerGap = (gaps[0] + gaps[1] + gaps[2]) / 3 / scale;
  const thumbSpread = dist(lm[4], lm[8]) / scale;
  const pinchTri = (dist(lm[4], lm[8]) + dist(lm[4], lm[12]) + dist(lm[8], lm[12])) / 3 / scale;
  const extended = [thumb, index, middle, ring, pinky] as ShapeFeatures['extended'];
  return {
    extended,
    extendedCount: extended.filter(Boolean).length,
    fingerGap,
    thumbSpread,
    pinchTri,
    scale,
  };
}

export const TOGETHER_GAP_MAX = 0.46;
export const SPREAD_GAP_MIN = 0.52;
export const THREE_PINCH_MAX = 0.42;

export function classifyHandShape(lm: Landmark[]): HandShape {
  const f = handFeatures(lm);
  if (!f) return 'none';
  const [, index, middle, ring, pinky] = f.extended;
  const curledCount = [index, middle, ring, pinky].filter((e) => !e).length;

  // Closed fist: all four fingers curled.
  // Closed fist: all four fingers curled into the palm (tips sit on their knuckles).
  if (curledCount === 4) return 'fist';

  // Three-finger pinch: thumb, index and middle tips meet tightly.
  if (f.pinchTri < THREE_PINCH_MAX && curledCount <= 2) return 'three_pinch';

  // One finger pointing: only index extended, middle/ring/pinky curled.
  if (index && !middle && !ring && !pinky) return 'one_finger';

  const fourExtended = index && middle && ring && pinky;
  if (fourExtended) {
    if (f.fingerGap >= SPREAD_GAP_MIN && f.thumbSpread >= 0.6) return 'five_spread';
    if (f.fingerGap < TOGETHER_GAP_MAX) return 'fingers_together';
    // in-between: lean toward whichever side is closer
    return f.fingerGap < (TOGETHER_GAP_MAX + SPREAD_GAP_MIN) / 2 ? 'fingers_together' : 'five_spread';
  }

  // Three fingers curled but not a fist and not a pinch: treat as fist-ish if ring+pinky curled and index curled
  if (curledCount === 3) return 'fist';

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
