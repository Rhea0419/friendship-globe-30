import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import landPointsJson from './data/land-points.json';
import {
  DEFAULT_SETTINGS,
  SAMPLE_MEMORIES,
  sortMemories,
  type AlbumSettings,
  type Memory,
} from './data/memories';
import { AmbientScore } from './audio/music';
import { MemoryLightbox } from './components/MemoryLightbox';
import { ManagePanel, type NewMemoryInput } from './components/ManagePanel';
import { createGlobe, type GlobeHandle } from './globe/createGlobe';
import { GESTURE_LABEL } from './gestures/classify';
import { useHandTracking } from './gestures/useHandTracking';
import {
  deleteCustomMemory,
  loadCustomAudio,
  loadCustomMemories,
  loadSettings,
  saveCustomAudio,
  saveCustomMemory,
  saveSettings,
} from './storage/albumDb';

const landPoints = landPointsJson as Array<[number, number]>;

function sleep(ms: number, alive: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    const started = performance.now();
    const tick = () => {
      if (!alive() || performance.now() - started >= ms) {
        resolve();
        return;
      }
      window.setTimeout(tick, 80);
    };
    tick();
  });
}

export default function App() {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const globeRef = useRef<GlobeHandle | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scoreRef = useRef<AmbientScore | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const memoriesRef = useRef<Memory[]>(SAMPLE_MEMORIES);
  const tourAlive = useRef(false);
  const settingsReady = useRef(false);

  const [settings, setSettings] = useState<AlbumSettings>(DEFAULT_SETTINGS);
  const [customMemories, setCustomMemories] = useState<Memory[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(false);
  const [gestureOn, setGestureOn] = useState(false);
  const [videoNode, setVideoNode] = useState<HTMLVideoElement | null>(null);
  const [touring, setTouring] = useState(false);
  const [musicOn, setMusicOn] = useState(false);
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [hintVisible, setHintVisible] = useState(true);

  const memories = useMemo(() => sortMemories([...SAMPLE_MEMORIES, ...customMemories]), [customMemories]);
  memoriesRef.current = memories;

  const bindVideo = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    setVideoNode(node);
  }, []);

  const lightboxMemory = memories.find((memory) => memory.id === lightboxId) ?? null;
  const lightboxIndex = lightboxMemory ? memories.findIndex((memory) => memory.id === lightboxMemory.id) : -1;

  function stopTour() {
    tourAlive.current = false;
    setTouring(false);
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const globe = createGlobe(stage, {
      landPoints,
      onSelect: (id) => {
        stopTour();
        setSelectedId(id);
        setLightboxId(id);
        setHintVisible(false);
        void globeRef.current?.focusMemory(id);
      },
      onInteract: () => {
        setHintVisible(false);
        if (tourAlive.current) stopTour();
      },
    });
    globeRef.current = globe;
    globe.setMemories(memoriesRef.current);
    const onResize = () => globe.resize();
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      globe.dispose();
      globeRef.current = null;
    };
  }, []);

  useEffect(() => {
    globeRef.current?.setMemories(memories);
  }, [memories]);

  useEffect(() => {
    globeRef.current?.setLabelsHidden(Boolean(lightboxId));
  }, [lightboxId]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadSettings(), loadCustomMemories(), loadCustomAudio()])
      .then(([storedSettings, storedMemories, audioUrl]) => {
        if (cancelled) return;
        setSettings(storedSettings);
        setCustomMemories(storedMemories);
        setCustomAudioUrl(audioUrl);
        settingsReady.current = true;
      })
      .catch(() => {
        settingsReady.current = true;
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!settingsReady.current) return;
    void saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    scoreRef.current = new AmbientScore();
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audioRef.current = audio;
    return () => {
      scoreRef.current?.stop();
      audio.pause();
    };
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (customAudioUrl) audio.src = customAudioUrl;
  }, [customAudioUrl]);

  async function setMusicPlaying(next: boolean) {
    const audio = audioRef.current;
    if (next) {
      if (customAudioUrl && audio) {
        scoreRef.current?.stop();
        audio.src = customAudioUrl;
        await audio.play();
      } else {
        await scoreRef.current?.start();
      }
      setMusicOn(true);
    } else {
      scoreRef.current?.stop();
      audio?.pause();
      setMusicOn(false);
    }
  }

  async function openMemory(id: string) {
    setSelectedId(id);
    setHintVisible(false);
    setLightboxId(id);
    await globeRef.current?.focusMemory(id);
  }

  function closeMemory() {
    setLightboxId(null);
  }

  function stepMemory(direction: -1 | 1) {
    if (lightboxIndex < 0) return;
    const next = memories[(lightboxIndex + direction + memories.length) % memories.length];
    void openMemory(next.id);
  }

  async function startTour() {
    if (touring) {
      stopTour();
      setLightboxId(null);
      await globeRef.current?.resetView();
      return;
    }
    tourAlive.current = true;
    setTouring(true);
    setLightboxId(null);
    setPanelOpen(false);
    for (const memory of memories) {
      if (!tourAlive.current) break;
      setSelectedId(memory.id);
      await globeRef.current?.focusMemory(memory.id);
      if (!tourAlive.current) break;
      setLightboxId(memory.id);
      await sleep(4200, () => tourAlive.current);
      setLightboxId(null);
      await sleep(280, () => tourAlive.current);
    }
    if (tourAlive.current) {
      await globeRef.current?.resetView();
    }
    tourAlive.current = false;
    setTouring(false);
  }

  const tracking = useHandTracking({
    enabled: gestureOn,
    video: videoNode,
    onMove: (dx, dy) => {
      if (tourAlive.current) stopTour();
      globeRef.current?.rotateBy(dx, dy);
    },
    onOpenPalm: (active) => {
      globeRef.current?.setPalmZoom(active);
    },
    onPinch: () => {
      const id = globeRef.current?.getFacingMemoryId();
      if (id) void openMemory(id);
    },
    onFist: () => {
      stopTour();
      setLightboxId(null);
      void globeRef.current?.resetView();
    },
  });

  async function addMemory(input: NewMemoryInput) {
    const memory: Memory = {
      id: `custom-${Date.now()}`,
      city: input.city,
      country: input.country,
      year: input.year,
      date: input.date,
      lat: input.lat,
      lng: input.lng,
      caption: input.caption,
      media: [],
      custom: true,
    };
    const saved = await saveCustomMemory(memory, input.files);
    setCustomMemories((current) => [...current, saved]);
    void openMemory(saved.id);
  }

  async function removeMemory(memory: Memory) {
    await deleteCustomMemory(memory);
    setCustomMemories((current) => current.filter((item) => item.id !== memory.id));
    if (lightboxId === memory.id) setLightboxId(null);
  }

  return (
    <div className={`app ${panelOpen ? 'panel-open' : ''} ${lightboxId ? 'lightbox-open' : ''}`}>
      <div className="cosmos" />
      <div className="stage" ref={stageRef} />

      <header className="hero">
        <p className="hero-kicker">认识三十周年纪念相册</p>
        <h1>{settings.title}</h1>
        <p className="hero-subtitle">{settings.subtitle}</p>
        <p className="hero-tagline">{settings.tagline}</p>
      </header>

      <div className="top-actions">
        <button className={gestureOn ? 'is-on' : ''} onClick={() => setGestureOn((value) => !value)}>
          {gestureOn ? '关闭手势交互' : '开启手势交互'}
        </button>
        <button className={touring ? 'is-on' : ''} onClick={() => void startTour()}>
          {touring ? '停止回忆巡游' : '开启回忆巡游'}
        </button>
        <button onClick={() => setPanelOpen(true)}>相册管理</button>
      </div>

      {hintVisible && <p className="hint">拖动旋转 · 滚轮缩放 · 点击星标打开回忆</p>}

      <nav className="timeline" aria-label="三十年足迹">
        {memories.map((memory) => (
          <button
            key={memory.id}
            className={memory.id === selectedId ? 'is-active' : ''}
            onClick={() => {
              stopTour();
              void openMemory(memory.id);
            }}
          >
            <span>{memory.year}</span>
            <strong>{memory.city}</strong>
          </button>
        ))}
      </nav>

      <button
        className="music-button"
        onClick={() => void setMusicPlaying(!musicOn)}
        aria-label={musicOn ? '暂停背景音乐' : '播放背景音乐'}
      >
        {musicOn ? '音乐开' : '音乐关'}
      </button>

      <div className={`gesture-dock ${gestureOn ? 'is-on' : ''} ${tracking.error ? 'has-error' : ''}`}>
        <video
          ref={bindVideo}
          className="gesture-preview"
          playsInline
          muted
          autoPlay
        />
        {gestureOn && (
          <div className="gesture-pill">
            <strong>{GESTURE_LABEL[tracking.gesture]}</strong>
            <span>{tracking.error ?? tracking.status}</span>
          </div>
        )}
      </div>

      <ManagePanel
        open={panelOpen}
        settings={settings}
        musicOn={musicOn}
        customMemories={customMemories}
        onClose={() => setPanelOpen(false)}
        onSettings={setSettings}
        onToggleMusic={() => void setMusicPlaying(!musicOn)}
        onUploadAudio={(file) => {
          void saveCustomAudio(file).then((url) => {
            setCustomAudioUrl((previous) => {
              if (previous) URL.revokeObjectURL(previous);
              return url;
            });
            void setMusicPlaying(true);
          });
        }}
        onAddMemory={addMemory}
        onDeleteMemory={(memory) => void removeMemory(memory)}
      />

      {lightboxMemory && (
        <MemoryLightbox
          memory={lightboxMemory}
          index={lightboxIndex}
          total={memories.length}
          onClose={closeMemory}
          onPrev={() => stepMemory(-1)}
          onNext={() => stepMemory(1)}
        />
      )}
    </div>
  );
}
