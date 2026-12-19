import { useEffect, useRef, useState } from 'react';
import { publicUrl } from '../lib/publicUrl';
import { classifyGesture, type GestureName } from './classify';

type HandTrackingOptions = {
  enabled: boolean;
  video: HTMLVideoElement | null;
  onMove: (dx: number, dy: number) => void;
  onOpenPalm: (active: boolean) => void;
  onPinch: () => void;
  onFist: () => void;
};

type HandLandmarkerLike = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => {
    landmarks: Array<Array<{ x: number; y: number; z: number }>>;
  };
  close: () => void;
};

export function useHandTracking(options: HandTrackingOptions) {
  const [gesture, setGesture] = useState<GestureName>('none');
  const [status, setStatus] = useState('手势交互未开启');
  const [error, setError] = useState<string | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!options.enabled) {
      setGesture('none');
      setStatus('手势交互未开启');
      setError(null);
      optionsRef.current.onOpenPalm(false);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarkerLike | null = null;
    let frame = 0;
    let lastVideoTime = -1;
    let stable: GestureName = 'none';
    let stableCount = 0;
    let armed = true;
    let palmX = 0;
    let palmY = 0;
    let hasPalm = false;
    let lastPalmAction: GestureName = 'none';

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
        setStatus('手势交互已开启 · 画面仅在本地处理');
      } catch (caught) {
        const name = caught instanceof DOMException ? caught.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError('相机权限被拒绝。你仍可以用鼠标或触控浏览地球与相册。');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('没有检测到摄像头。鼠标与触控仍然可用。');
        } else {
          setError('暂时无法开启手势交互。鼠标与触控仍然可用。');
        }
        setStatus('手势交互不可用');
        return;
      }

      const loop = () => {
        if (cancelled || !landmarker || !video) return;
        frame = window.requestAnimationFrame(loop);
        if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
        lastVideoTime = video.currentTime;
        const result = landmarker.detectForVideo(video, performance.now());
        const landmarks = result.landmarks[0];
        if (!landmarks) {
          stable = 'none';
          stableCount = 0;
          hasPalm = false;
          armed = true;
          setGesture('none');
          if (lastPalmAction === 'open') optionsRef.current.onOpenPalm(false);
          lastPalmAction = 'none';
          return;
        }

        const next = classifyGesture(landmarks);
        if (next === stable) stableCount += 1;
        else {
          stable = next;
          stableCount = 1;
        }
        const needed = next === 'pinch' || next === 'fist' ? 4 : 2;
        const current = stableCount >= needed ? stable : 'move';
        setGesture(current);

        const palm = landmarks[9];
        const mirroredX = 1 - palm.x;
        if (!hasPalm) {
          palmX = mirroredX;
          palmY = palm.y;
          hasPalm = true;
        }
        const dx = mirroredX - palmX;
        const dy = palm.y - palmY;
        palmX += dx * 0.45;
        palmY += dy * 0.45;

        if (current === 'open') {
          if (lastPalmAction !== 'open') optionsRef.current.onOpenPalm(true);
          lastPalmAction = 'open';
          armed = true;
          return;
        }
        if (lastPalmAction === 'open') optionsRef.current.onOpenPalm(false);

        if (current === 'pinch' || current === 'fist') {
          if (armed) {
            armed = false;
            if (current === 'pinch') optionsRef.current.onPinch();
            else optionsRef.current.onFist();
          }
          lastPalmAction = current;
          return;
        }

        armed = true;
        lastPalmAction = 'move';
        if (Math.hypot(dx, dy) > 0.002) {
          optionsRef.current.onMove(dx * 3.4, dy * 2.6);
        }
      };

      frame = window.requestAnimationFrame(loop);
    }

    void start();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      optionsRef.current.onOpenPalm(false);
      landmarker?.close();
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
    };
  }, [options.enabled, options.video]);

  return { gesture, status, error };
}
