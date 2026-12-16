import { useEffect, useRef } from 'react';
import { inOut, lerpQuad, quadToMatrix3d, rectQuad, scaleQuad, segment as seg } from './quad';

// Photo geometry (image pixels). Swap these for your own photo.
const IMG_W = 4096;
const IMG_H = 2640;
const CARD_CORNERS = [
  [1738, 944],
  [2359, 994],
  [2359, 1984],
  [1738, 2052]
];

// Motion numbers
const DOLLY = 0.18; // camera move: how much the photo grows
const DOLLY_END = 0.7; // ...over this part of the scroll
const TURN_END = 0.45; // card turns to face the camera
const GROW_FROM = 0.5; // card grows past the screen
const GROW_TO = 0.82;
const RIM = [0.1, 0.4];
const FADE_LIGHT = [0.15, 0.4];
const FILL = [0.35, 0.62];
const PLANE_W = 652;
const PLANE_H = 1024;

export default function Portal({ state, photo, shoe }) {
  const mediaRef = useRef(null);
  const overRef = useRef(null);
  const boxRef = useRef(null);
  const lightRef = useRef(null);
  const portalRef = useRef(null);
  const rimRef = useRef(null);
  const fillRef = useRef(null);

  useEffect(() => {
    const media = mediaRef.current;
    const over = overRef.current;
    const box = boxRef.current;
    const light = lightRef.current;
    const portal = portalRef.current;
    const rim = rimRef.current;
    const fill = fillRef.current;
    let raf = 0;
    let dirty = true;
    let last = '';

    const ro = new ResizeObserver(() => {
      dirty = true;
    });
    ro.observe(media);
    ro.observe(box);

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const key = `${state.scale}|${state.face}|${state.flash}|${state.p}`;
      if (!dirty && key === last) return;
      last = key;
      dirty = false;

      const p = state.p;
      // 1. grow the screen-shaped box from the centre
      const sc = `scale(${state.scale})`;
      media.style.transform = sc;
      over.style.transform = sc;

      // untransformed layout
      const W = media.offsetWidth;
      const H = media.offsetHeight;
      const bx = box.offsetLeft;
      const by = box.offsetTop;
      const bw = box.offsetWidth;
      const bh = box.offsetHeight;
      if (!bw || !W) return;

      // 2. the glass card in the photo
      const base = CARD_CORNERS.map(([x, y]) => ({
        x: bx + (x / IMG_W) * bw,
        y: by + (y / IMG_H) * bh
      }));
      const c = {
        x: base.reduce((a, q) => a + q.x, 0) / 4,
        y: base.reduce((a, q) => a + q.y, 0) / 4
      };

      // 3. camera move
      const d = 1 + DOLLY * inOut(seg(p, 0, DOLLY_END));
      box.style.transformOrigin = `${c.x - bx}px ${c.y - by}px`;
      box.style.transform = `scale(${d})`;
      const inPhoto = scaleQuad(base, c, d);

      // 4. turn to face the camera
      const h = ((inPhoto[3].y - inPhoto[0].y + inPhoto[2].y - inPhoto[1].y) / 2) * 1.06;
      const turned = lerpQuad(
        inPhoto,
        rectQuad(c.x, c.y, (h * PLANE_W) / PLANE_H, h),
        inOut(seg(p, 0, TURN_END))
      );

      // 5. grow past the screen
      const coverH = Math.max(H, (W * PLANE_H) / PLANE_W) * 1.2;
      const cover = rectQuad(W / 2, H / 2, (coverH * PLANE_W) / PLANE_H, coverH);
      const quad = lerpQuad(turned, cover, Math.pow(seg(p, GROW_FROM, GROW_TO), 3));

      // 6. same matrix on both planes
      const m = quadToMatrix3d(PLANE_W, PLANE_H, quad);
      light.style.transform = m;
      portal.style.transform = m;

      // 7. opacities
      light.style.opacity = String(state.face * (1 - seg(p, FADE_LIGHT[0], FADE_LIGHT[1])));
      rim.style.opacity = String(Math.max(state.flash, seg(p, RIM[0], RIM[1])));
      fill.style.opacity = String(seg(p, FILL[0], FILL[1]));
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [state]);

  return (
    <>
      <div className="pt-media" ref={mediaRef} data-media>
        <div className="pt-photo" ref={boxRef}>
          <img src={photo} alt="A glass card standing in a sunset desert" draggable="false" />
        </div>
        <div className="pt-plane pt-light" ref={lightRef} aria-hidden="true">
          <img className="pt-shoe" src={shoe} alt="" draggable="false" />
        </div>
      </div>
      <div className="pt-over" ref={overRef} data-over>
        <div className="pt-plane pt-portal" ref={portalRef} aria-hidden="true">
          <div className="pt-portal-fill" ref={fillRef} />
          <div className="pt-portal-rim" ref={rimRef} />
        </div>
      </div>
    </>
  );
}
