import { useEffect, useMemo, useRef, useState } from 'react';
import { gsap } from 'gsap';
import './Shuffle.css';

type ShuffleProps = {
  text: string;
  className?: string;
  style?: React.CSSProperties;
  shuffleDirection?: 'left' | 'right' | 'up' | 'down';
  duration?: number;
  ease?: string;
  tag?: 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'p' | 'span' | 'div';
  textAlign?: React.CSSProperties['textAlign'];
  onShuffleComplete?: () => void;
  shuffleTimes?: number;
  stagger?: number;
  scrambleCharset?: string;
  colorFrom?: string;
  colorTo?: string;
  play?: boolean;
};

function charWidthFallback(char: string) {
  return char === ' ' ? 16 : 32;
}

function charHeightFallback(el: HTMLElement) {
  const fontSize = Number.parseFloat(window.getComputedStyle(el).fontSize || '48');
  return fontSize * 1.1;
}

export function Shuffle({
  text,
  className = '',
  style = {},
  shuffleDirection = 'down',
  duration = 0.66,
  ease = 'power3.out',
  tag = 'div',
  textAlign = 'center',
  onShuffleComplete,
  shuffleTimes = 4,
  stagger = 0,
  scrambleCharset = '',
  colorFrom,
  colorTo,
  play = true,
}: ShuffleProps) {
  const ref = useRef<HTMLElement | null>(null);
  const wrappersRef = useRef<HTMLElement[]>([]);
  const tlRef = useRef<gsap.core.Timeline | null>(null);
  const [ready, setReady] = useState(false);

  const commonStyle = useMemo(() => ({ textAlign, ...style }), [style, textAlign]);
  const classes = useMemo(() => `shuffle-parent ${ready ? 'is-ready' : ''} ${className}`.trim(), [className, ready]);
  const Tag = tag;

  useEffect(() => {
    const el = ref.current;
    if (!el || !text || !play) {
      return undefined;
    }

    const teardown = () => {
      if (tlRef.current) {
        tlRef.current.kill();
        tlRef.current = null;
      }
      wrappersRef.current.forEach((wrap) => {
        const inner = wrap.firstElementChild as HTMLElement | null;
        const original = inner?.querySelector('[data-orig="1"]') as HTMLElement | null;
        if (original && wrap.parentNode) {
          wrap.parentNode.replaceChild(original, wrap);
        }
      });
      wrappersRef.current = [];
      setReady(false);
    };

    const sourceChars = Array.from(text).map((char) => {
      const span = document.createElement('span');
      span.textContent = char;
      span.className = 'shuffle-char';
      span.style.display = shuffleDirection === 'up' || shuffleDirection === 'down' ? 'block' : 'inline-block';
      span.style.textAlign = 'center';
      span.setAttribute('data-orig', '1');
      return span;
    });

    el.replaceChildren(...sourceChars);

    const rolls = Math.max(1, Math.floor(shuffleTimes));
    const rand = (set: string) => set.charAt(Math.floor(Math.random() * set.length)) || '';

    sourceChars.forEach((ch) => {
      const parent = ch.parentElement;
      if (!parent) return;

      const char = ch.textContent || '';
      const w = Math.max(ch.getBoundingClientRect().width, charWidthFallback(char));
      const h = Math.max(ch.getBoundingClientRect().height, charHeightFallback(el));

      const wrap = document.createElement('span');
      wrap.className = 'shuffle-char-wrapper';
      Object.assign(wrap.style, {
        width: `${w}px`,
        height: shuffleDirection === 'up' || shuffleDirection === 'down' ? `${h}px` : 'auto',
      });

      const inner = document.createElement('span');
      Object.assign(inner.style, {
        display: shuffleDirection === 'up' || shuffleDirection === 'down' ? 'inline-flex' : 'inline-block',
        flexDirection: shuffleDirection === 'up' || shuffleDirection === 'down' ? 'column' : 'row',
        whiteSpace: shuffleDirection === 'up' || shuffleDirection === 'down' ? 'normal' : 'nowrap',
      });

      parent.insertBefore(wrap, ch);
      wrap.appendChild(inner);

      const firstOrig = ch.cloneNode(true) as HTMLElement;
      firstOrig.style.width = `${w}px`;
      inner.appendChild(firstOrig);

      for (let k = 0; k < rolls; k += 1) {
        const clone = ch.cloneNode(true) as HTMLElement;
        if (scrambleCharset && char !== ' ') {
          clone.textContent = rand(scrambleCharset);
        }
        clone.style.width = `${w}px`;
        inner.appendChild(clone);
      }

      inner.appendChild(ch);

      const steps = rolls + 1;

      if (shuffleDirection === 'right' || shuffleDirection === 'down') {
        const firstCopy = inner.firstElementChild as HTMLElement | null;
        const real = inner.lastElementChild as HTMLElement | null;
        if (real) inner.insertBefore(real, inner.firstChild);
        if (firstCopy) inner.appendChild(firstCopy);
      }

      if (shuffleDirection === 'left' || shuffleDirection === 'right') {
        const startX = shuffleDirection === 'right' ? -steps * w : 0;
        const finalX = shuffleDirection === 'right' ? 0 : -steps * w;
        gsap.set(inner, { x: startX, y: 0, force3D: true });
        inner.setAttribute('data-final-x', String(finalX));
      } else {
        const startY = shuffleDirection === 'down' ? -steps * h : 0;
        const finalY = shuffleDirection === 'down' ? 0 : -steps * h;
        gsap.set(inner, { x: 0, y: startY, force3D: true });
        inner.setAttribute('data-final-y', String(finalY));
      }

      if (colorFrom) {
        inner.style.color = colorFrom;
      }

      wrappersRef.current.push(wrap);
    });

    setReady(true);

    const strips = wrappersRef.current.map((wrapper) => wrapper.firstElementChild as HTMLElement).filter(Boolean);
    const isVertical = shuffleDirection === 'up' || shuffleDirection === 'down';

    const timeline = gsap.timeline({
      onComplete: () => {
        wrappersRef.current.forEach((wrap) => {
          const strip = wrap.firstElementChild as HTMLElement | null;
          const real = strip?.querySelector('[data-orig="1"]') as HTMLElement | null;
          if (!strip || !real) return;
          strip.replaceChildren(real);
          strip.style.transform = 'none';
          if (colorTo) {
            strip.style.color = colorTo;
          }
        });
        onShuffleComplete?.();
      },
    });

    const vars: gsap.TweenVars = {
      duration,
      ease,
      force3D: true,
      stagger,
    };

    if (isVertical) {
      vars.y = (_index: number, target: HTMLElement) => parseFloat(target.getAttribute('data-final-y') || '0');
    } else {
      vars.x = (_index: number, target: HTMLElement) => parseFloat(target.getAttribute('data-final-x') || '0');
    }

    timeline.to(strips, vars, 0);

    if (colorFrom && colorTo) {
      timeline.to(strips, { color: colorTo, duration, ease, stagger }, 0);
    }

    tlRef.current = timeline;

    return () => {
      teardown();
    };
  }, [colorFrom, colorTo, duration, ease, onShuffleComplete, play, scrambleCharset, shuffleDirection, shuffleTimes, stagger, text]);

  return (
    <Tag ref={ref as never} className={classes} style={commonStyle}>
      {text}
    </Tag>
  );
}

export default Shuffle;
