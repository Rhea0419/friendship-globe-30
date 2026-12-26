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
import { OpeningLetter, type LetterPhase } from './components/OpeningLetter';
import { ManagePanel, type NewMemoryInput } from './components/ManagePanel';
import { createGlobe, type GlobeHandle } from './globe/createGlobe';
import { useHandTracking } from './gestures/useHandTracking';
import { COUNTRY_ZH } from './gestures/countryNames';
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
  const [letterPhase, setLetterPhase] = useState<LetterPhase>('closed');
  const [cityId, setCityId] = useState<string | null>(null);
  const [, setFocusId] = useState<string | null>(null);
  const [lightboxSlide, setLightboxSlide] = useState(0);
  const [clusterIds, setClusterIds] = useState<string[] | null>(null);
  const clusterOpenedAt = useRef(0);
  const cityIdRef = useRef<string | null>(null);
  const lightboxIdRef = useRef<string | null>(null);
  cityIdRef.current = cityId;
  lightboxIdRef.current = lightboxId;
  const letterPhaseRef = useRef<LetterPhase>('closed');
  letterPhaseRef.current = letterPhase;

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
        setHintVisible(false);
        setClusterIds(null);
        enterCity(id);
      },
      onCluster: (ids) => {
        stopTour();
        setHintVisible(false);
        clusterOpenedAt.current = performance.now();
        setClusterIds(ids);
      },
      onPhotoTap: (memoryId, index) => {
        setLightboxSlide(index);
        setLightboxId(memoryId);
      },
      onFocusChange: (id) => setFocusId(id),
      onCountryFocus: (country) => {
        countryFocusRef.current = country;
        setCountryFocus(country);
      },
      onCityChange: (id) => {
        setCityId(id);
      },
      onInteract: () => {
        setHintVisible(false);
        if (tourAlive.current) stopTour();
      },
    });
    globeRef.current = globe;
    globe.setMemories(memoriesRef.current);
    globe.prepareReveal();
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

  function enterCity(id: string) {
    setSelectedId(id);
    setHintVisible(false);
    setLightboxId(null);
    void globeRef.current?.enterCity(id);
  }

  function exitCity() {
    setLightboxId(null);
    void globeRef.current?.exitCity();
  }

  function closeMemory() {
    setLightboxId(null);
  }

  function stepMemory(direction: -1 | 1) {
    if (lightboxIndex < 0) return;
    const next = memories[(lightboxIndex + direction + memories.length) % memories.length];
    setLightboxSlide(0);
    enterCity(next.id);
  }

  async function startTour() {
    if (touring) {
      stopTour();
      setLightboxId(null);
      await globeRef.current?.exitCity();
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
      await globeRef.current?.enterCity(memory.id);
      if (!tourAlive.current) break;
      await sleep(4600, () => tourAlive.current);
    }
    if (tourAlive.current) {
      await globeRef.current?.exitCity();
      await globeRef.current?.resetView();
    }
    tourAlive.current = false;
    setTouring(false);
  }

  const [countryFocus, setCountryFocus] = useState<string | null>(null);
  const countryFocusRef = useRef<string | null>(null);
  const [legendOpen, setLegendOpen] = useState(false);
  const [photoIdx, setPhotoIdx] = useState(0);

  const modeOf = (): 'overview' | 'city' | 'fullscreen' =>
    lightboxIdRef.current ? 'fullscreen' : cityIdRef.current ? 'city' : 'overview';

  function gestureEnterCity() {
    const globe = globeRef.current;
    if (!globe) return;
    // Prefer the country locked by the still-focus; if the lock was released, use whatever
    // country is at the screen centre right now (recomputed), never a neighbouring memory.
    const country = globe.getCenterCountry() ?? globe.focusCenterCountry();
    if (country) {
      const memoryId = globe.getCountryMemoryId(country);
      if (memoryId) enterCity(memoryId);
      else {
        setSelectedId(null);
        setHintVisible(false);
        setLightboxId(null);
        void globe.enterCountry(country);
      }
      return;
    }
    const id = globe.getFocusId();
    if (id) enterCity(id);
  }

  function gestureBackToGlobe() {
    stopTour();
    setLightboxId(null);
    if (cityIdRef.current) exitCity();
    else void globeRef.current?.resetView();
  }

  const tracking = useHandTracking({
    enabled: gestureOn,
    video: videoNode,
    getMode: modeOf,
    onRotate: (dx, dy) => {
      if (tourAlive.current) stopTour();
      if (modeOf() !== 'overview') return;
      // dx > 0: her real hand moved right -> surface follows to the right.
      // dy > 0: hand moved down (image y grows downward) -> surface follows downward.
      globeRef.current?.gestureRotate(dx, dy);
    },
    onStill: () => {
      if (modeOf() !== 'overview') return;
      const country = globeRef.current?.focusCenterCountry() ?? null;
      countryFocusRef.current = country;
      setCountryFocus(country);
    },
    onSpread: () => {
      if (tourAlive.current) stopTour();
      if (modeOf() !== 'overview') return;
      gestureEnterCity();
    },
    onPhotoStep: (direction) => {
      if (modeOf() !== 'city') return;
      globeRef.current?.stepPhoto(direction);
      setPhotoIdx(globeRef.current?.getPhotoIndex() ?? 0);
    },
    onPinchRelease: () => {
      if (modeOf() !== 'city') return;
      const city = cityIdRef.current;
      if (!city || city.startsWith('country:')) return;
      const index = globeRef.current?.getPhotoIndex() ?? 0;
      setLightboxSlide(index);
      setLightboxId(city);
    },
    onPinchBack: () => {
      if (lightboxIdRef.current) setLightboxId(null);
    },
    onFist: () => {
      gestureBackToGlobe();
    },
  });

  // Pause idle auto-rotation whenever a hand is visible.
  useEffect(() => {
    if (!gestureOn) return;
    if (tracking.feedback?.handVisible) globeRef.current?.pauseAutoRotate();
  }, [gestureOn, tracking.feedback]);

  useEffect(() => {
    if (!gestureOn) globeRef.current?.setFocusEnabled(true);
  }, [gestureOn]);

  useEffect(() => {
    globeRef.current?.setIdleSpinSuppressed(gestureOn);
  }, [gestureOn]);

  // Debug/test handle for automated landmark tests.
  useEffect(() => {
    (window as unknown as { __app?: unknown }).__app = {
      globe: () => globeRef.current,
      state: () => ({
        cityId: cityIdRef.current,
        lightboxId: lightboxIdRef.current,
        mode: modeOf(),
        country: globeRef.current?.getCenterCountry() ?? null,
        photoIndex: globeRef.current?.getPhotoIndex() ?? 0,
        photoCount: globeRef.current?.getPhotoCount() ?? 0,
        letterPhase: letterPhaseRef.current,
      }),
      setGestureOn: (on: boolean) => setGestureOn(on),
    };
  }, []);

  const letterTimer = useRef<number | null>(null);

  function clearLetterTimer() {
    if (letterTimer.current != null) {
      window.clearTimeout(letterTimer.current);
      letterTimer.current = null;
    }
  }

  async function openLetter() {
    if (letterPhaseRef.current !== 'closed') return;
    setLetterPhase('opening');
    letterPhaseRef.current = 'opening';
    if (!musicOn) void setMusicPlaying(true).catch(() => undefined);
    clearLetterTimer();
    letterTimer.current = window.setTimeout(() => {
      letterTimer.current = null;
      if (letterPhaseRef.current !== 'opening') return;
      setLetterPhase('reading');
      letterPhaseRef.current = 'reading';
    }, 1600);
  }

  function enterFromLetter() {
    clearLetterTimer();
    setLetterPhase('done');
    letterPhaseRef.current = 'done';
    void globeRef.current?.playReveal();
  }

  function skipLetter() {
    clearLetterTimer();
    setLetterPhase('done');
    letterPhaseRef.current = 'done';
    globeRef.current?.skipReveal();
  }

  function replayLetter() {
    clearLetterTimer();
    stopTour();
    setLightboxId(null);
    setPanelOpen(false);
    globeRef.current?.prepareReveal();
    void globeRef.current?.resetView();
    setCityId(null);
    letterPhaseRef.current = 'closed';
    setLetterPhase('closed');
  }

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
    enterCity(saved.id);
  }

  async function removeMemory(memory: Memory) {
    await deleteCustomMemory(memory);
    setCustomMemories((current) => current.filter((item) => item.id !== memory.id));
    if (lightboxId === memory.id) setLightboxId(null);
  }

  function countryLabel(name: string | null) {
    if (!name) return '';
    return COUNTRY_ZH[name] ?? name;
  }

  function gestureStatusText() {
    if (tracking.error) return tracking.error;
    if (!tracking.ready) return '手势识别启动中…';
    const fb = tracking.feedback;
    if (!fb || !fb.handVisible) return '未检测到手部，请将手举到镜头前';
    if (lightboxId) {
      if (fb.shape === 'fist') return '握拳 · 返回地球全景';
      if (fb.shape === 'three_pinch') return '三指捏合 · 返回选图';
      return '全屏预览 · 三指捏合返回';
    }
    if (cityId && cityId.startsWith('country:')) {
      if (fb.shape === 'fist') return '握拳 · 返回地球全景';
      return '探索 · ' + countryLabel(cityId.slice('country:'.length)) + ' · 暂未添加照片';
    }
    if (cityId) {
      if (fb.shape === 'fist') return '握拳 · 返回地球全景';
      if (fb.shape === 'three_pinch') return '三指捏合中…松开放大';
      const count = globeRef.current?.getPhotoCount() ?? 0;
      const idx = (globeRef.current?.getPhotoIndex() ?? photoIdx) + 1;
      if (fb.shape === 'one_finger') return '单指左右滑 · 切换照片 (' + idx + '/' + Math.max(count, 1) + ')';
      return '城市地图 · ' + (memories.find((m) => m.id === cityId)?.city ?? '') + ' · 单指左右滑切换照片';
    }
    if (fb.shape === 'five_spread') return '五指张开 · 进入城市地图';
    if (fb.shape === 'fist') return '握拳 · 返回地球全景';
    if (fb.shape === 'fingers_together' && fb.still) {
      return countryFocus ? '聚焦 · ' + countryLabel(countryFocus) : '手停 · 聚焦屏幕中心国家';
    }
    if (fb.shape === 'fingers_together') return '并拢滑移 · 旋转地球';
    return fb.label;
  }

  function gestureHintText() {
    if (lightboxId) return '三指捏合返回选图 · 握拳回地球';
    if (cityId && cityId.startsWith('country:')) return '握拳回地球 · 可在相册管理中添加这里的照片';
    if (cityId) return '单指左右滑切图 · 三指捏合松开放大 · 握拳回地球';
    return '并拢划动转地球 · 手停选国家 · 五指张开放大';
  }

  return (
    <div className={`app ${panelOpen ? 'panel-open' : ''} ${lightboxId ? 'lightbox-open' : ''} ${letterPhase !== 'done' ? 'intro-active' : ''}`}>
      <div className="cosmos" />
      <div className="stage" ref={stageRef} />

      <header className="hero">
        <p className="hero-kicker">Best Friends · 30th Anniversary</p>
        <h1>{settings.title}</h1>
        <p className="hero-subtitle">
          <span className="hero-rule" aria-hidden="true" />
          <span>1996 — 2026</span>
          <span className="hero-rule" aria-hidden="true" />
        </p>
        <p className="hero-tagline">{settings.tagline}</p>
      </header>

      <div className="top-actions" role="toolbar" aria-label="相册控制">
        <button
          className={musicOn ? 'icon-btn is-on' : 'icon-btn'}
          onClick={() => void setMusicPlaying(!musicOn)}
          aria-label={musicOn ? '暂停背景音乐' : '播放背景音乐'}
          aria-pressed={musicOn}
          title={musicOn ? '暂停音乐' : '播放音乐'}
        >
          {musicOn ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="16" r="2.5" /><path d="M3 3l18 18" /></svg>
          )}
        </button>
        <button
          className={gestureOn ? 'icon-btn is-on' : 'icon-btn'}
          onClick={() => setGestureOn((value) => !value)}
          aria-label={gestureOn ? '关闭手势交互' : '开启手势交互'}
          aria-pressed={gestureOn}
          title={gestureOn ? '关闭手势' : '开启手势'}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11" /><path d="M11 10.5V5a1.5 1.5 0 0 1 3 0v5.5" /><path d="M14 10.5V6.5a1.5 1.5 0 0 1 3 0V13" /><path d="M8 12l-1.6-1.6a1.4 1.4 0 0 0-2 2L8 16.5A5 5 0 0 0 12.5 20H14a4 4 0 0 0 4-4v-3" /></svg>
        </button>
        <button
          className={touring ? 'icon-btn is-on' : 'icon-btn'}
          onClick={() => void startTour()}
          aria-label={touring ? '停止回忆巡游' : '开启回忆巡游'}
          aria-pressed={touring}
          title={touring ? '停止巡游' : '回忆巡游'}
        >
          {touring ? (
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
          )}
        </button>
        <button
          className={panelOpen ? 'icon-btn is-on' : 'icon-btn'}
          onClick={() => setPanelOpen((value) => !value)}
          aria-label="相册管理"
          title="相册管理"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10" /><path d="M18 7h2" /><circle cx="16" cy="7" r="2" /><path d="M4 17h4" /><path d="M12 17h8" /><circle cx="10" cy="17" r="2" /></svg>
        </button>
      </div>

      {hintVisible && <p className="hint">拖动旋转 · 双指缩放 · 轻点星标打开回忆</p>}

      <nav className="timeline" aria-label="三十年足迹">
        {memories.map((memory) => (
          <button
            key={memory.id}
            className={memory.id === selectedId ? 'is-active' : ''}
            onClick={() => {
              stopTour();
              enterCity(memory.id);
            }}
          >
            <strong>{memory.city}</strong>
            <span>{memory.year || ""}</span>
          </button>
        ))}
      </nav>

      <video ref={bindVideo} className="gesture-video-hidden" playsInline muted autoPlay preload="auto" aria-hidden="true" tabIndex={-1} />
      {gestureOn && letterPhase === 'done' && (
        <div className={'gesture-hud' + (tracking.error ? ' has-error' : '')}>
          <div className="gesture-pill" role="status">
            <span className={'gesture-dot' + (tracking.feedback?.handVisible ? ' is-live' : '')} aria-hidden="true" />
            <span>{gestureStatusText()}</span>
            <button
              type="button"
              className="gesture-help"
              aria-label="手势说明"
              aria-expanded={legendOpen}
              onClick={() => setLegendOpen((v) => !v)}
            >
              ?
            </button>
          </div>
          <p className="gesture-next-hint">{gestureHintText()}</p>
          {legendOpen && (
            <ul className="gesture-legend">
              <li><b>手指并拢</b> 上下左右划 · 旋转地球</li>
              <li><b>手停不动</b> 聚焦并高亮屏幕中心的国家</li>
              <li><b>五指张开</b> 放大到当前国家的城市地图</li>
              <li><b>伸一根手指</b> 左右滑动切换照片</li>
              <li><b>三指捏合再放开</b> 放大照片 · 全屏时再捏合返回</li>
              <li><b>握拳</b> 回到地球全景</li>
            </ul>
          )}
        </div>
      )}

      <ManagePanel
        open={panelOpen}
        onReplayLetter={replayLetter}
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

      <OpeningLetter
        phase={letterPhase}
        kicker="Best Friends · 30 Years"
        to={settings.letterTo}
        body={settings.letterBody}
        signature={settings.letterSign}
        onOpen={() => void openLetter()}
        onSkip={skipLetter}
        onEnter={enterFromLetter}
      />

      {letterPhase === 'done' && (
        <button className="letter-replay" onClick={replayLetter} aria-label="重温开场信" title="重温开场信">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="6" width="17" height="12" rx="1.5" /><path d="M4 7l8 6 8-6" /></svg>
        </button>
      )}

      {clusterIds && clusterIds.length > 1 && (
        <div className="cluster-chooser" role="dialog" aria-label="选择地点">
          <p>这里有几个地点，选一个打开</p>
          <div className="cluster-list">
            {clusterIds.map((id) => {
              const memory = memories.find((item) => item.id === id);
              if (!memory) return null;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    // the tap that opened this chooser also produces a click; ignore it
                    if (performance.now() - clusterOpenedAt.current < 450) return;
                    setClusterIds(null);
                    enterCity(id);
                  }}
                >
                  <strong>{memory.city}</strong>
                  {memory.year ? <span>{memory.year}</span> : null}
                </button>
              );
            })}
          </div>
          <button type="button" className="cluster-close" onClick={() => setClusterIds(null)}>取消</button>
        </div>
      )}

      {lightboxMemory && (
        <MemoryLightbox
          memory={lightboxMemory}
          index={lightboxIndex}
          total={memories.length}
          onClose={closeMemory}
          onPrev={() => stepMemory(-1)}
          onNext={() => stepMemory(1)}
          initialSlide={lightboxSlide}
        />
      )}
    </div>
  );
}
