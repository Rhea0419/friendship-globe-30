import { useEffect, useState } from 'react';

export type LetterPhase = 'closed' | 'opening' | 'reading' | 'done';

type OpeningLetterProps = {
  phase: LetterPhase;
  kicker: string;
  to: string;
  body: string;
  signature: string;
  onOpen: () => void;
  onSkip: () => void;
  onEnter: () => void;
};

export function OpeningLetter({ phase, kicker, to, body, signature, onOpen, onSkip, onEnter }: OpeningLetterProps) {
  const [mounted, setMounted] = useState(phase !== 'done');

  useEffect(() => {
    if (phase !== 'done') {
      setMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setMounted(false), 1400);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (!mounted) return null;

  const paragraphs = body
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const envelopeTo = to.replace(/[：:]$/, '');
  const preview = paragraphs.slice(0, 2);
  const reading = phase === 'reading';

  return (
    <div className={`letter-overlay phase-${phase}`} aria-hidden={phase === 'done'}>
      <div className="letter-glow" aria-hidden="true" />
      <div className="letter-stage">
        <p className="letter-kicker">{kicker}</p>
        <button
          type="button"
          className="envelope"
          onClick={onOpen}
          disabled={phase !== 'closed'}
          aria-label="轻触拆信"
        >
          <span className="envelope-paper">
            <span className="envelope-grain" aria-hidden="true" />
            <span className="letter-sheet">
              <span className="letter-sheet-to">{to}</span>
              {preview.map((line, index) => (
                <span className="letter-sheet-line" key={index}>
                  {line}
                </span>
              ))}
              <span className="letter-sheet-sign">{signature}</span>
            </span>
            <span className="envelope-flap" aria-hidden="true" />
            <span className="envelope-pocket" aria-hidden="true" />
            <span className="envelope-to">{envelopeTo}</span>
            <span className="wax-seal" aria-hidden="true">
              <span>30</span>
            </span>
            <span className="envelope-sprig" aria-hidden="true" />
          </span>
        </button>
        <p className="letter-hint">轻触拆信</p>
        <button type="button" className="letter-skip" onClick={onSkip}>
          跳过
        </button>
      </div>

      {reading && (
        <div className="letter-reader">
          <button type="button" className="letter-skip letter-reader-skip" onClick={onSkip}>
            跳过
          </button>
          <article className="letter-paper" aria-label="给徐菲的信">
            <header className="letter-paper-head" aria-hidden="true">
              <span className="letter-paper-rule" />
              <span className="letter-paper-mark">1996 — 2026</span>
              <span className="letter-paper-rule" />
            </header>
            <p className="letter-paper-to">{to}</p>
            {paragraphs.map((line, index) => (
              <p className="letter-paper-line" key={index}>
                {line}
              </p>
            ))}
            <p className="letter-paper-sign">{signature}</p>
            <div className="letter-paper-end">
              <span className="letter-paper-seal" aria-hidden="true">30</span>
              <button type="button" className="letter-enter" onClick={onEnter}>
                走进我们的世界
              </button>
            </div>
          </article>
        </div>
      )}

      <div className="letter-burst" aria-hidden="true" />
    </div>
  );
}
