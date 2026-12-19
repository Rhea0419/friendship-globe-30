import { classifyGesture } from '../src/gestures/classify.ts';

function hand(overrides) {
  const landmarks = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.62 }));
  landmarks[0] = { x: 0.5, y: 0.82 };
  landmarks[9] = { x: 0.5, y: 0.58 };
  Object.entries(overrides).forEach(([index, point]) => {
    landmarks[Number(index)] = point;
  });
  return landmarks;
}

const open = hand({
  4: { x: 0.34, y: 0.5 },
  6: { x: 0.42, y: 0.46 },
  8: { x: 0.38, y: 0.28 },
  10: { x: 0.5, y: 0.42 },
  12: { x: 0.5, y: 0.22 },
  14: { x: 0.58, y: 0.44 },
  16: { x: 0.62, y: 0.26 },
  18: { x: 0.64, y: 0.48 },
  20: { x: 0.7, y: 0.32 },
});

const fist = hand({
  4: { x: 0.47, y: 0.61 },
  6: { x: 0.44, y: 0.52 },
  8: { x: 0.48, y: 0.6 },
  10: { x: 0.5, y: 0.52 },
  12: { x: 0.5, y: 0.6 },
  14: { x: 0.56, y: 0.53 },
  16: { x: 0.55, y: 0.61 },
  18: { x: 0.6, y: 0.55 },
  20: { x: 0.58, y: 0.62 },
});

const pinch = hand({
  4: { x: 0.47, y: 0.4 },
  6: { x: 0.44, y: 0.48 },
  8: { x: 0.49, y: 0.39 },
  10: { x: 0.52, y: 0.44 },
  12: { x: 0.54, y: 0.26 },
  14: { x: 0.58, y: 0.46 },
  16: { x: 0.6, y: 0.3 },
  18: { x: 0.63, y: 0.5 },
  20: { x: 0.66, y: 0.34 },
});

const cases = [
  ['open', open, 'open'],
  ['fist', fist, 'fist'],
  ['pinch', pinch, 'pinch'],
];

let failed = false;
for (const [name, landmarks, expected] of cases) {
  const actual = classifyGesture(landmarks);
  console.log(`${name}: ${actual}`);
  if (actual !== expected) failed = true;
}

if (failed) {
  console.error('Gesture classification mismatch');
  process.exit(1);
}
