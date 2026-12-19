export type GestureName = 'none' | 'move' | 'open' | 'pinch' | 'fist';

export type Landmark = {
  x: number;
  y: number;
  z?: number;
};

function distance(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function classifyGesture(landmarks: Landmark[]): GestureName {
  if (landmarks.length < 21) return 'none';

  const wrist = landmarks[0];
  const palm = landmarks[9];
  const scale = Math.max(distance(wrist, palm), 0.001);
  const pinch = distance(landmarks[4], landmarks[8]) / scale;

  const curled = (tip: number, pip: number) => distance(landmarks[tip], wrist) < distance(landmarks[pip], wrist) * 1.08;
  const fingersCurled = [curled(8, 6), curled(12, 10), curled(16, 14), curled(20, 18)];
  const curledCount = fingersCurled.filter(Boolean).length;
  const middleExtended = !fingersCurled[1];
  const spread = distance(landmarks[8], landmarks[20]) / scale;

  if (curledCount >= 3) return 'fist';
  if (pinch < 0.5 && (middleExtended || !fingersCurled[2])) return 'pinch';
  if (curledCount === 0 && pinch > 0.62 && spread > 0.85) return 'open';
  return 'move';
}

export const GESTURE_LABEL: Record<GestureName, string> = {
  none: '等待手掌',
  move: '横移手掌 · 转动地球',
  open: '张开手掌 · 拉近星光',
  pinch: '捏合手指 · 打开回忆',
  fist: '握拳 · 回到全球',
};
