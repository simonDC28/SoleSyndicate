import { useEffect, useRef } from 'react';

// Glass-ring cursor for mouse devices. Eases 30% of the way per frame at 60fps.
export default function Cursor() {
  const ref = useRef(null);

  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const el = ref.current;
    document.documentElement.setAttribute('data-custom-cursor', '');
    const target = { x: -100, y: -100 };
    const pos = { x: -100, y: -100 };
    let first = true;
    let raf = 0;
    let last = performance.now();

    const onMove = (e) => {
      target.x = e.clientX;
      target.y = e.clientY;
      if (first) {
        pos.x = target.x;
        pos.y = target.y;
        first = false;
      }
      el.style.opacity = '1';
    };
    const onOut = (e) => {
      if (!e.relatedTarget) el.style.opacity = '0';
    };
    const tick = (now) => {
      const k = 1 - Math.pow(0.7, (now - last) / 16.67);
      last = now;
      pos.x += (target.x - pos.x) * k;
      pos.y += (target.y - pos.y) * k;
      el.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0) translate(-50%, -50%)`;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    window.addEventListener('pointermove', onMove);
    document.addEventListener('mouseout', onOut);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseout', onOut);
      document.documentElement.removeAttribute('data-custom-cursor');
    };
  }, []);

  return <div className="pt-cursor" ref={ref} aria-hidden="true" />;
}
