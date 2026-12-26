import { classifyHandShape, type HandShape, type Landmark } from './gestureClassifier';

export type GestureMode = 'overview' | 'city' | 'fullscreen';

export type GestureEngineEvents = {
  getMode: () => GestureMode;
  /** Globe overview: rotate by mirrored, normalized hand deltas (dx>0 = hand moved to her right). */
  onRotate: (dx: number, dy: number) => void;
  /** Globe overview: hand held still -> focus the country at screen centre. */
  onStill: () => void;
  /** Globe overview: five fingers spread -> zoom into the focused country/city. */
  onSpread: () => void;
  /** City mode: one-finger swipe steps the highlighted photo. */
  onPhotoStep: (direction: -1 | 1) => void;
  /** City mode: three-finger pinch then release -> enlarge highlighted photo. */
  onPinchRelease: () => void;
  /** Fullscreen: three-finger pinch -> back to city photo selection. */
  onPinchBack: () => void;
  /** Any state: closed fist -> globe overview. */
  onFist: () => void;
  /** Live feedback for the HUD. */
  onFeedback?: (feedback: GestureFeedback) => void;
};

export type GestureFeedback = {
  handVisible: boolean;
  shape: HandShape;
  still: boolean;
  pinching: boolean;
  label: string;
};

const SHAPE_HOLD_MS = 70;
const STILL_MS = 350;
const STILL_REFRESH_MS = 250;
const STILL_SPEED = 0.07; // normalized units / second
const SPREAD_HOLD_MS = 200;
const FIST_HOLD_MS = 180;
const PINCH_MIN_MS = 120;
const PINCH_BACK_MS = 150;
const PHOTO_STEP = 0.06;
const PHOTO_COOLDOWN_MS = 260;
const DEADZONE = 0.0012;
/** A 25%-of-frame swipe should turn the globe ~80 degrees. */
export const ROTATE_GAIN_X = 5.6;
export const ROTATE_GAIN_Y = 4.8;

/**
 * Turns a stream of landmark frames into gesture actions.
 * Kept free of DOM/camera code so it can be driven by synthetic frames in tests.
 */
export class GestureEngine {
  private events: GestureEngineEvents;
  private candidate: HandShape = 'none';
  private candidateSince = 0;
  private shape: HandShape = 'none';

  private sx = 0;
  private sy = 0;
  private hasPalm = false;
  private lastTime = 0;
  private speed = 0;
  private stillSince = 0;
  private stillFired = false;
  private lastStillEmit = 0;

  private spreadSince = 0;
  private spreadArmed = true;
  private fistSince = 0;
  private fistArmed = true;

  private pinchActive = false;
  private pinchSince = 0;
  private pinchFiredBack = false;

  private pointAnchorX: number | null = null;
  private lastStepAt = 0;

  constructor(events: GestureEngineEvents) {
    this.events = events;
  }

  reset() {
    this.hasPalm = false;
    this.shape = 'none';
    this.candidate = 'none';
    this.pinchActive = false;
    this.pointAnchorX = null;
    this.stillFired = false;
    this.spreadSince = 0;
    this.fistSince = 0;
  }

  /**
   * Feed one frame. lm is null when no hand is detected. now in ms.
   * aspect = camera frame width / height, used only for pose classification.
   */
  process(lm: Landmark[] | null, now: number, aspect = 1) {
    if (!lm || lm.length < 21) {
      // losing the hand while pinching counts as a release
      if (this.pinchActive) this.releasePinch(now);
      this.reset();
      this.feedback(false, 'none', false);
      return;
    }
    const mode = this.events.getMode();
    const raw = classifyHandShape(lm, aspect);

    // shape hysteresis
    if (raw !== this.candidate) {
      this.candidate = raw;
      this.candidateSince = now;
    }
    if (raw !== this.shape && (now - this.candidateSince >= SHAPE_HOLD_MS || this.shape === 'none')) {
      const previous = this.shape;
      this.shape = raw;
      this.spreadSince = 0;
      this.fistSince = 0;
      this.pointAnchorX = null;
      // re-evaluate stillness when the pose changes
      if (previous !== raw) this.stillSince = now;
    }

    // palm tracking point: wrist (0), mirrored horizontally so moving the real hand
    // (the wrist stays put when the fingers open from together to spread, unlike MCP 9)
    // to the right yields positive dx.
    const palm = lm[0];
    const mx = 1 - palm.x;
    const my = palm.y;
    const dt = this.lastTime ? Math.max(1, now - this.lastTime) / 1000 : 1 / 30;
    this.lastTime = now;
    if (!this.hasPalm) {
      this.sx = mx;
      this.sy = my;
      this.hasPalm = true;
      this.stillSince = now;
    }
    const px = this.sx;
    const py = this.sy;
    // light EMA: responsive but removes landmark jitter
    this.sx += (mx - this.sx) * 0.55;
    this.sy += (my - this.sy) * 0.55;
    let dx = this.sx - px;
    let dy = this.sy - py;
    const instSpeed = Math.hypot(mx - px, my - py) / dt;
    this.speed += (instSpeed - this.speed) * 0.35;
    if (Math.abs(dx) < DEADZONE) dx = 0;
    if (Math.abs(dy) < DEADZONE) dy = 0;

    // ---- three-finger pinch (tracked across shapes so the release is detected)
    if (this.shape === 'three_pinch') {
      if (!this.pinchActive) {
        this.pinchActive = true;
        this.pinchSince = now;
        this.pinchFiredBack = false;
      }
      if (mode === 'fullscreen' && !this.pinchFiredBack && now - this.pinchSince >= PINCH_BACK_MS) {
        this.pinchFiredBack = true;
        this.events.onPinchBack();
      }
      this.feedback(true, this.shape, false);
      return;
    }
    if (this.pinchActive) {
      this.releasePinch(now);
    }

    // ---- closed fist
    if (this.shape === 'fist') {
      if (this.fistSince === 0) this.fistSince = now;
      if (this.fistArmed && now - this.fistSince >= FIST_HOLD_MS) {
        this.fistArmed = false;
        this.events.onFist();
      }
      this.feedback(true, this.shape, false);
      return;
    }
    this.fistSince = 0;
    this.fistArmed = true;

    // ---- five fingers spread
    if (this.shape === 'five_spread') {
      if (this.spreadSince === 0) this.spreadSince = now;
      if (mode === 'overview' && this.spreadArmed && now - this.spreadSince >= SPREAD_HOLD_MS) {
        this.spreadArmed = false;
        this.events.onSpread();
      }
      this.feedback(true, this.shape, false);
      return;
    }
    this.spreadSince = 0;
    this.spreadArmed = true;

    // ---- one finger point: swipe left/right to step photos (city mode)
    if (this.shape === 'one_finger') {
      const tipX = 1 - lm[8].x;
      if (mode === 'city') {
        if (this.pointAnchorX === null) this.pointAnchorX = tipX;
        const delta = tipX - this.pointAnchorX;
        if (Math.abs(delta) >= PHOTO_STEP && now - this.lastStepAt >= PHOTO_COOLDOWN_MS) {
          this.lastStepAt = now;
          // hand moves right -> next photo
          this.events.onPhotoStep(delta > 0 ? 1 : -1);
          this.pointAnchorX = tipX;
        } else if (Math.abs(delta) >= PHOTO_STEP) {
          this.pointAnchorX = tipX - Math.sign(delta) * PHOTO_STEP * 0.5;
        }
      }
      this.feedback(true, this.shape, false);
      return;
    }

    // ---- fingers together: rotate globe (overview); still -> focus centre country
    if (this.shape === 'fingers_together' || this.shape === 'other') {
      const moving = this.speed > STILL_SPEED || Math.hypot(dx, dy) > 0.0025;
      if (moving) {
        this.stillSince = now;
        this.stillFired = false;
      }
      const still = now - this.stillSince >= STILL_MS;
      if (mode === 'overview') {
        if (this.shape === 'fingers_together' && !still && (dx !== 0 || dy !== 0)) {
          this.events.onRotate(dx * ROTATE_GAIN_X, dy * ROTATE_GAIN_Y);
        }
        if (still && (!this.stillFired || now - this.lastStillEmit >= STILL_REFRESH_MS)) {
          this.stillFired = true;
          this.lastStillEmit = now;
          // keep re-emitting while held still so the focused country (outline + pill)
          // follows the screen centre if the globe orientation changes meanwhile
          this.events.onStill();
        }
      }
      this.feedback(true, this.shape, still);
      return;
    }

    this.feedback(true, this.shape, false);
  }

  private releasePinch(now: number) {
    const held = now - this.pinchSince;
    const firedBack = this.pinchFiredBack;
    this.pinchActive = false;
    if (firedBack) return;
    const mode = this.events.getMode();
    if (held < PINCH_MIN_MS) return;
    if (mode === 'city') this.events.onPinchRelease();
    else if (mode === 'fullscreen') this.events.onPinchBack();
  }

  private feedback(handVisible: boolean, shape: HandShape, still: boolean) {
    if (!this.events.onFeedback) return;
    const mode = this.events.getMode();
    let label: string;
    if (!handVisible) label = '未检测到手部，请将手举到镜头前';
    else if (shape === 'three_pinch') label = mode === 'fullscreen' ? '三指捏合 · 返回选图' : '三指捏合中…松开放大';
    else if (shape === 'fist') label = '握拳 · 返回地球全景';
    else if (shape === 'five_spread') label = mode === 'overview' ? '五指张开 · 进入城市地图' : '五指张开';
    else if (shape === 'one_finger') label = mode === 'city' ? '单指左右滑 · 切换照片' : '单指';
    else if (shape === 'fingers_together') label = still ? '手停 · 聚焦屏幕中心国家' : '并拢滑移 · 旋转地球';
    else label = '已识别手部 · 并拢手指滑动可转地球';
    this.events.onFeedback({ handVisible, shape, still, pinching: this.pinchActive, label });
  }
}
