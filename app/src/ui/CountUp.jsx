// A number that counts up to its value when it first appears (or changes). Instant with Reduce Motion.
import { useEffect, useRef, useState } from 'preact/hooks';

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function CountUp({ value, format = (n) => String(Math.round(n)), ms = 700 }) {
  const [shown, setShown] = useState(reduced() || !Number.isFinite(value) ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(value) || reduced()) { setShown(value); return undefined; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - (1 - k) ** 3;
      setShown(a + (value - a) * eased);
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); from.current = value; };
  }, [value]);
  // Screen readers get the final value straight away.
  return (
    <>
      <span aria-hidden="true">{Number.isFinite(shown) ? format(shown) : shown}</span>
      <span class="sr-only">{Number.isFinite(value) ? format(value) : value}</span>
    </>
  );
}
