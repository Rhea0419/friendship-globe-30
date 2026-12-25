import { useEffect, useRef, useState } from 'react';
import type { Memory } from '../data/memories';

type MemoryLightboxProps = {
  memory: Memory;
  index: number;
  total: number;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  initialSlide?: number;
  onSlideChange?: (index: number) => void;
};

export function MemoryLightbox({
  memory,
  index,
  total,
  onClose,
  onPrev,
  onNext,
  initialSlide = 0,
  onSlideChange,
}: MemoryLightboxProps) {
  const [slide, setSlide] = useState(initialSlide);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const media = memory.media[slide] ?? memory.media[0];

  useEffect(() => {
    setSlide(initialSlide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [memory.id]);

  useEffect(() => {
    setSlide(initialSlide);
  }, [initialSlide]);

  useEffect(() => {
    onSlideChange?.(slide);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide]);

  useEffect(() => {
    const node = videoRef.current;
    return () => {
      node?.pause();
    };
  }, [slide, memory.id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') onPrev();
      if (event.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onPrev, onNext]);

  if (!media) return null;

  return (
    <div className="lightbox-backdrop" onClick={onClose}>
      <article
        className="lightbox"
        role="dialog"
        aria-modal="true"
        aria-label={`${memory.city}的回忆`}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="icon-button lightbox-close" onClick={onClose} aria-label="关闭回忆">
          关闭
        </button>
        <div className="lightbox-media">
          {media.type === 'video' ? (
            <video
              key={media.id}
              ref={videoRef}
              src={media.src}
              poster={media.poster}
              controls
              playsInline
              preload="metadata"
            />
          ) : (
            <img key={media.id} src={media.src} alt={media.alt} />
          )}
          {memory.media.length > 1 && (
            <>
              <button
                className="media-nav prev"
                onClick={() => setSlide((value) => (value - 1 + memory.media.length) % memory.media.length)}
                aria-label="上一张"
              >
                ‹
              </button>
              <button
                className="media-nav next"
                onClick={() => setSlide((value) => (value + 1) % memory.media.length)}
                aria-label="下一张"
              >
                ›
              </button>
              <div className="media-dots">
                {memory.media.map((item, itemIndex) => (
                  <button
                    key={item.id}
                    className={itemIndex === slide ? 'is-active' : ''}
                    onClick={() => setSlide(itemIndex)}
                    aria-label={`第 ${itemIndex + 1} 个回忆`}
                  />
                ))}
              </div>
            </>
          )}
        </div>
        <div className="lightbox-copy">
          <p className="eyebrow">
            {memory.date ? memory.country + ' · ' + memory.date : memory.country}
          </p>
          <h2>{memory.city}</h2>
          {memory.year ? <p className="lightbox-year">{memory.year}</p> : null}
          <p className="lightbox-caption">{memory.caption}</p>
          <div className="lightbox-nav">
            <button onClick={onPrev}>上一站</button>
            <span>
              {index + 1} / {total}
            </span>
            <button onClick={onNext}>下一站</button>
          </div>
        </div>
      </article>
    </div>
  );
}
