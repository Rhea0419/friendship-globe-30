import { useEffect, useRef, useState } from 'react';
import { publicUrl } from '../lib/publicUrl';
import { GestureEngine, type GestureEngineEvents, type GestureFeedback } from './gestureEngine';
import type { HandShape, Landmark } from './gestureClassifier';

export type HandPose = HandShape;

type HandTrackingOptions = Omit<GestureEngineEvents, 'onFeedback'> & {
  enabled: boolean;
  video: HTMLVideoElement | null;
};

type HandLandmarkerLike = {
  detectForVideo: (video: HTMLVideoElement, timestamp: number) => {
    landmarks: Array<Array<Landmark>>;
  };
  close: () => void;
};

declare global {
  interface Window {
    /** Test hook: lets automated tests feed synthetic landmark frames through the real engine. */
    __gestureFeed?: (landmarks: Landmark[] | null, now?: number, aspect?: number) => void;
    __gestureVideoState?: () => { readyState: number; videoWidth: number; paused: boolean; currentTime: number; delegate: string };
  }
}

export function useHandTracking(options: HandTrackingOptions) {
  const [gesture, setGesture] = useState<HandShape>('none');
  const [feedback, setFeedback] = useState<GestureFeedback | null>(null);
  const [status, setStatus] = useState('手势交互未开启');
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!options.enabled) {
      setGesture('none');
      setFeedback(null);
      setStatus('手势交互未开启');
      setError(null);
      setReady(false);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let landmarker: HandLandmarkerLike | null = null;
    let delegateUsed = '';
    let frame = 0;
    let lastVideoTime = -1;
    let lastFrameAt = performance.now();
    let watchdog = 0;
    let lastFeedbackKey = '';
    let testFeedActive = false;

    const video = options.video;
    if (!video) {
      setError('摄像头画面尚未就绪。');
      return;
    }

    const engine = new GestureEngine({
      getMode: () => optionsRef.current.getMode(),
      onRotate: (dx, dy) => optionsRef.current.onRotate(dx, dy),
      onStill: () => optionsRef.current.onStill(),
      onSpread: () => optionsRef.current.onSpread(),
      onPhotoStep: (d) => optionsRef.current.onPhotoStep(d),
      onPinchRelease: () => optionsRef.current.onPinchRelease(),
      onPinchBack: () => optionsRef.current.onPinchBack(),
      onFist: () => optionsRef.current.onFist(),
      onFeedback: (fb) => {
        const key = fb.label;
        if (key !== lastFeedbackKey) {
          lastFeedbackKey = key;
          setFeedback(fb);
          setGesture(fb.handVisible ? fb.shape : 'none');
        }
      },
    });

    // Test hook (used by automated landmark tests; harmless in production).
    window.__gestureFeed = (landmarks, now, aspect) => {
      testFeedActive = true;
      engine.process(landmarks, now ?? performance.now(), aspect ?? 1);
    };
    window.__gestureVideoState = () => ({
      readyState: video.readyState,
      videoWidth: video.videoWidth,
      paused: video.paused,
      currentTime: video.currentTime,
      delegate: delegateUsed,
    });

    async function start() {
      setStatus('手势识别启动中…');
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
        video.setAttribute('playsinline', 'true');
        video.setAttribute('webkit-playsinline', 'true');
        video.muted = true;
        video.srcObject = stream;
        try {
          await video.play();
        } catch {
          // Some mobile browsers reject the first play(); retry shortly.
          await new Promise((resolve) => window.setTimeout(resolve, 250));
          await video.play().catch(() => undefined);
        }
        // Wait until frames are actually decodable.
        const waitStart = performance.now();
        while (!cancelled && (video.readyState < 2 || video.videoWidth === 0) && performance.now() - waitStart < 6000) {
          if (video.paused) await video.play().catch(() => undefined);
          await new Promise((resolve) => window.setTimeout(resolve, 100));
        }

        setStatus('手势识别启动中…');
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
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          });

        try {
          landmarker = await create('GPU');
          delegateUsed = 'GPU';
        } catch {
          landmarker = await create('CPU');
          delegateUsed = 'CPU';
        }
        if (cancelled) {
          landmarker.close();
          return;
        }
        setReady(true);
        setStatus('已开启手势 · 请将手举到镜头前');

        // If the first GPU inference throws (some mobile GPUs), fall back to CPU.
        let gpuFailures = 0;
        const detect = (timestamp: number) => {
          if (!landmarker || !video) return null;
          try {
            return landmarker.detectForVideo(video, timestamp);
          } catch (caught) {
            if (delegateUsed === 'GPU') {
              gpuFailures += 1;
              if (gpuFailures >= 2) {
                const old = landmarker;
                delegateUsed = 'CPU-switching';
                create('CPU')
                  .then((cpu) => {
                    if (cancelled) {
                      cpu.close();
                      return;
                    }
                    landmarker = cpu;
                    delegateUsed = 'CPU';
                    old.close();
                  })
                  .catch(() => {
                    delegateUsed = 'GPU';
                  });
              }
              return null;
            }
            throw caught;
          }
        };

        // Watchdog: mobile browsers may pause a hidden/offscreen video. Keep it playing.
        watchdog = window.setInterval(() => {
          if (cancelled || !video) return;
          if (video.paused || performance.now() - lastFrameAt > 1500) {
            void video.play().catch(() => undefined);
          }
        }, 1000);

        let lastTimestamp = 0;
        const loop = () => {
          if (cancelled || !video) return;
          frame = window.requestAnimationFrame(loop);
          if (video.readyState < 2 || video.videoWidth === 0) return;
          if (video.currentTime === lastVideoTime) return;
          lastVideoTime = video.currentTime;
          lastFrameAt = performance.now();
          let timestamp = performance.now();
          if (timestamp <= lastTimestamp) timestamp = lastTimestamp + 1;
          lastTimestamp = timestamp;
          const result = detect(timestamp);
          if (!result) return;
          if (testFeedActive) return;
          const landmarks = result.landmarks[0] ?? null;
          const aspect = video.videoHeight > 0 ? video.videoWidth / video.videoHeight : 1;
          engine.process(landmarks, performance.now(), aspect);
        };
        frame = window.requestAnimationFrame(loop);
      } catch (caught) {
        const name = caught instanceof DOMException ? caught.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError('相机权限被拒绝，请在浏览器设置中允许摄像头；仍可用触控或鼠标浏览。');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('没有检测到摄像头，仍可用触控或鼠标浏览。');
        } else {
          setError('暂时无法开启手势，仍可用触控或鼠标浏览。');
        }
        setStatus('手势交互不可用');
      }
    }

    void start();

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearInterval(watchdog);
      landmarker?.close();
      stream?.getTracks().forEach((track) => track.stop());
      if (video) video.srcObject = null;
      delete window.__gestureFeed;
      delete window.__gestureVideoState;
    };
  }, [options.enabled, options.video]);

  return { gesture, feedback, status, error, ready };
}
