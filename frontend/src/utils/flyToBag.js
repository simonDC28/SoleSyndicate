// "Add to bag" animation: a copy of the sneaker photo flies along a curved path
// (a quadratic bezier that peaks above the straight line) into the bag icon,
// then the bag icon bounces. Uses the Web Animations API, so no extra library.

const STEPS = 28; // keyframes sampled along the curve
const DURATION_MS = 750;

function center(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function flyToBag(imgEl, bagEl) {
  try {
    if (!imgEl || !bagEl || typeof document === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const from = imgEl.getBoundingClientRect();
    const to = bagEl.getBoundingClientRect();
    if (!from.width || !from.height || !to.width || !to.height) return;

    const start = center(from);
    const end = center(to);
    // Control point: halfway across, pulled up so the path bends into an arc.
    const lift = Math.max(120, Math.abs(end.y - start.y) * 0.5 + 90);
    const ctrl = { x: (start.x + end.x) / 2, y: Math.min(start.y, end.y) - lift };

    const endScale = Math.min(1, Math.max(0.12, 28 / Math.max(from.width, from.height)));

    const clone = document.createElement('img');
    clone.src = imgEl.currentSrc || imgEl.src;
    clone.alt = '';
    clone.setAttribute('aria-hidden', 'true');
    Object.assign(clone.style, {
      position: 'fixed',
      left: `${from.left}px`,
      top: `${from.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
      objectFit: 'contain',
      pointerEvents: 'none',
      zIndex: '99999',
      borderRadius: '12px',
      willChange: 'transform, opacity'
    });
    document.body.appendChild(clone);

    const frames = [];
    for (let i = 0; i <= STEPS; i += 1) {
      const t = i / STEPS;
      const u = 1 - t;
      // Quadratic bezier position of the photo's centre.
      const x = u * u * start.x + 2 * u * t * ctrl.x + t * t * end.x;
      const y = u * u * start.y + 2 * u * t * ctrl.y + t * t * end.y;
      const scale = 1 + (endScale - 1) * t;
      frames.push({
        transform: `translate(${x - start.x}px, ${y - start.y}px) scale(${scale})`,
        opacity: t > 0.85 ? 1 - (t - 0.85) / 0.15 * 0.6 : 1,
        offset: t
      });
    }

    const anim = clone.animate(frames, {
      duration: DURATION_MS,
      easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
      fill: 'forwards'
    });

    const finish = () => {
      clone.remove();
      bagEl.animate(
        [
          { transform: 'scale(1)' },
          { transform: 'scale(1.25)', offset: 0.35 },
          { transform: 'scale(0.92)', offset: 0.65 },
          { transform: 'scale(1)' }
        ],
        { duration: 380, easing: 'ease-out' }
      );
    };
    anim.onfinish = finish;
    anim.oncancel = () => clone.remove();
  } catch {
    /* the animation is only decoration: never block adding to the bag */
  }
}