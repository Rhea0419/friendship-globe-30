import { useEffect, useRef, useState } from 'react';
import { publicUrl } from '../lib/publicUrl';
import { classifyGesture, type GestureName } from './classify';

export type HandPose = 'none' | 'move' | 'spread' | 'pinch' | 'fist';

type HandTrackingOptions = {
  enabled: boolean;
  video: HTMLVideoElement | null;
  /** Smoothed palm movement since last frame, in normalized units (mirrored x). */
  onMove: (dx: number, dy: number) => void;
  /** Fired once when a spread / open palm is held steady. */
  onSpread: () => void;
  /** Fired once when a pinch is held for the dwell time. */
  onPinch: () => void;
  /** Fired once when a closed fist is held for the dwell time. */
  onFist: () => void;
  onPose?: (pose: HandPose) => void;
};

type HandLandmarkerLike = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => {
    landmarks: Array<Array<{ x: number; y: number; z: number }>>;
  };
  close: () => void;
};

const DWELL_MS = 250;
const SPREAD_DWELL_MS = 450;
const DEADZONE = 0.0035;
const EMA_ALPHA = 0.32;

export function useHandTracking(options: HandTrackingOptions) {
  const [gesture, setGesture] = useState<HandPose>('none');
  const [status, setStatus] = useState('手势交互未开启');
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!options.enabled) {
      setGesture('none');
      setStatus('手势交互未开启');
      setError(null);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarkerLike | null = null;
    let frame = 0;
    let lastVideoTime = -1;

    // smoothing state
    let sx = 0;
    let sy = 0;
    let hasPalm = false;

    // pose state machine
    let candidate: GestureName = 'none';
    let candidateSince = 0;
    let stablePose: GestureName = 'none';
    let pinchArmed = true;
    let fistArmed = true;
    let spreadArmed = true;
    let pinchStart = 0;
    let fistStart = 0;
    let spreadStart = 0;
    let lastPoseSent: HandPose = 'none';

    const video = options.video;
    if (!video) {
      setError('摄像头画面尚未就绪。');
      return;
    }

    async function start() {
      setStatus('正在请求摄像头…');
      setError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('unsupported');
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
        if (cancelled || !video) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();

        setStatus('正在加载手势模型…');
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(publicUrl('mediapipe/wasm'));
        const create = async (delegate: 'GPU' | 'CPU') =>
          vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath: publicUrl('models/hand_landmarker.task'),
              delegate,
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.6,
            minHandPresenceConfidence: 0.6,
            minTrackingConfidence: 0.6,
          });

        try {
          landmarker = await create('GPU');
        } catch {
          landmarker = await create('CPU');
        }
        if (cancelled) {
          landmarker.close();
          return;
        }
        setStatus('手势模式 · 画面仅在本地处理');
      } catch (caught) {
        const name = caught instanceof DOMException ? caught.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError('相机权限被拒绝，仍可用触控或鼠标浏览。');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('没有检测到摄像头，仍可用触控或鼠标浏览。');
        } else {
          setError('暂时无法开启手势，仍可用触控或鼠标浏览。');
        }
        setStatus('手势交互不可用');
        return;
      }

      const sendPose = (pose: HandPose) => {
        if (pose !== lastPoseSent) {
          lastPoseSent = pose;
          setGesture(pose);
          optionsRef.current.onPose?.(pose);
        }
      };

      const loop = () => {
        if (cancelled || !landmarker || !video) return;
        frame = window.requestAnimationFrame(loop);
        if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
        lastVideoTime = video.currentTime;
        const result = landmarker.detectForVideo(video, performance.now());
        const landmarks = result.landmarks[0];
        const now = performance.now();
        if (!landmarks) {
          hasPalm = false;
          stablePose = 'none';
          candidate = 'none';
          pinchArmed = true;
          fistArmed = true;
          spreadArmed = true;
          sendPose('none');
          return;
        }

        const raw = classifyGesture(landmarks);
        if (raw !== candidate) {
          candidate = raw;
          candidateSince = now;
        }
        // small hysteresis: require ~80ms of consistent classification
        if (now - candidateSince > 80) stablePose = candidate;

        // EMA smoothing of palm center (landmark 9), mirrored
        const palm = landmarks[9];
        const mx = 1 - palm.x;
        const my = palm.y;
        if (!hasPalm) {
          sx = mx;
          sy = my;
          hasPalm = true;
        }
        const px = sx;
        const py = sy;
        sx += (mx - sx) * EMA_ALPHA;
        sy += (my - sy) * EMA_ALPHA;
        let dx = sx - px;
        let dy = sy - py;
        if (Math.abs(dx) < DEADZONE) dx = 0;
        if (Math.abs(dy) < DEADZONE) dy = 0;

        if (stablePose === 'pinch') {
          if (pinchStart === 0) pinchStart = now;
          fistStart = 0;
          spreadStart = 0;
          sendPose('pinch');
          if (pinchArmed && now - pinchStart >= DWELL_MS) {
            pinchArmed = false;
            optionsRef.current.onPinch();
          }
          return;
        }
        pinchStart = 0;
        pinchArmed = true;

        if (stablePose === 'fist') {
          if (fistStart === 0) fistStart = now;
          spreadStart = 0;
          sendPose('fist');
          if (fistArmed && now - fistStart >= DWELL_MS) {
            fistArmed = false;
            optionsRef.current.onFist();
          }
          return;
        }
        fistStart = 0;
        fistArmed = true;

        if (stablePose === 'open') {
          if (spreadStart === 0) spreadStart = now;
          sendPose('spread');
          if (spreadArmed && now - spreadStart >= SPREAD_DWELL_MS) {
            spreadArmed = false;
            optionsRef.current.onSpread();
          }
          // allow gentle rotation while spreading
          if (dx !== 0 || dy !== 0) optionsRef.current.onMove(dx * 2.2, dy * 1.8);
          return;
        }
        spreadStart = 0;
        spreadArmed = true;

        sendPose('move');
        if (dx !== 0 || dy !== 0) {
          optionsRef.current.onMove(dx * 3.6, dy * 2.8);
        }
      };

      frame = window.requestAnimationFrame(loop);
    }

    void start();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      landmarker?.close();
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [options.enabled, options.video]);

  return { gesture, status, error };
}
