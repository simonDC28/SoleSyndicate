import { useEffect, useRef, useState } from 'react';

const TAU = Math.PI * 2;
const SHOE_LEN = 1.9; // every model is scaled to this length so they all look the same size
const SHOE_H = 0.9; // tallest silhouette, used to fit the camera
// Look of the carousel: the selected (front) shoe is solid, side-on and in full colour.
// Every OTHER shoe looks like the same pale grey ghost behind it (grey, faded, side-on).
//   SIDE_TURN        how far a shoe turns as it travels round the ring
//                    (0 = all stay side-on like the front one, 0.5 = turned part-way)
//   BACK_OPACITY     how solid the furthest shoe is (1 = solid, lower = more faded)
//   UNSELECTED_GRAY  how grey the non-selected shoes go (1 = black-and-white, 0 = keep colour)
//   GHOST_LIGHT      brightness of the lightest part of a ghost (white parts of the shoe)
//   GHOST_DEPTH      how much darker the darkest parts go, so a black sole and a white
//                    upper keep some contrast but every ghost shares the SAME pale tone,
//                    whatever the shoe's own colours (GHOST_LIGHT = GHOST_DEPTH = 1 gives the
//                    old look, where a dark sole stays almost black)
// The colour fades in as a shoe turns to the front.
const SIDE_TURN = 0;
const BACK_OPACITY = 0.34;
const UNSELECTED_GRAY = 1;
const GHOST_LIGHT = 0.95;
const GHOST_DEPTH = 0.5;
// 360 turntable: the selected shoe slowly spins all the way round so you see every side.
//   SPIN_SECONDS   seconds for one full turn
//   SPIN_SELECTED  spin the shoe at the front
//   SPIN_OTHERS    also spin the shoes behind it
// A shoe that stops being selected eases back to its side-on view instead of snapping.
const SPIN_SECONDS = 10;
const SPIN_SELECTED = true;
const SPIN_OTHERS = false;

const defaultVisible = (stage) => getComputedStyle(stage).visibility !== 'hidden';

/**
 * All sneakers in ONE 3D scene, standing on a ring like a carousel. The active shoe is in
 * front and large; the others sit behind it, smaller and faded. Drag sideways to spin the
 * ring; on release it settles on the nearest shoe. Click a background shoe to bring it
 * round. three.js and the .glb files load lazily (the active shoe first, then the rest),
 * so nothing blocks the intro. The poster photo stays until the first model is drawn and is
 * the fallback when WebGL is unavailable.
 *
 * shoes      [{ id, label, name, model, poster, envIntensity }]  (label = short button text,
 *            name = full name for the photo's alt text and screen readers)
 * active     index of the shoe in front (controlled)
 * onChange   (index) => void, called when the person drags or clicks to another shoe
 * radius     ring radius (shoe lengths are 1.9), bigger = neighbours further apart
 * elev       camera height above the ring, degrees
 * fit        size of the front shoe (1 = the default size: about 60% of the screen width,
 *            or 1.3x its height if that is smaller; nearly full width on a phone)
 * distance   camera distance from the front shoe; the field of view is derived from it so
 *            the perspective stays the same whatever size the canvas is
 * sway       idle left/right sway in radians (0 = perfectly steady)
 * isVisible  (stageEl) => boolean, so hidden screens do not burn frames
 */
export default function ShoeCarousel({
  shoes,
  active,
  onChange,
  className = '',
  stageProps = {},
  radius = 3.4,
  elev = 13,
  fit = 1,
  distance = 4.2,
  sway = 0,
  isVisible = defaultVisible
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);

  // live values the render loop reads without re-creating the scene
  const api = useRef({ goTo: () => {}, idx: active });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // the parent changed `active` (buttons, auto-rotate): turn the ring the short way round
  useEffect(() => {
    api.current.goTo(active);
  }, [active]);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;

    let disposed = false;
    let raf = 0;
    let cleanup = () => {};
    const N = shoes.length;
    const STEP = TAU / N;

    (async () => {
      try {
        const [THREE, { GLTFLoader }, { RoomEnvironment }] = await Promise.all([
          import('three'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/environments/RoomEnvironment.js')
        ]);
        if (disposed) return;

        const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.NoToneMapping;

        const scene = new THREE.Scene();
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        const key = new THREE.DirectionalLight(0xffffff, 0.55);
        key.position.set(-2.5, 3.5, 3);
        scene.add(key, new THREE.HemisphereLight(0xffffff, 0xb9b2aa, 0.15));

        const camera = new THREE.PerspectiveCamera(24, 16 / 9, 0.1, 80);

        // soft contact shadow, shared by every shoe
        const sc = document.createElement('canvas');
        sc.width = sc.height = 128;
        const sg = sc.getContext('2d');
        const grad = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(0,0,0,0.34)');
        grad.addColorStop(0.45, 'rgba(0,0,0,0.12)');
        grad.addColorStop(0.8, 'rgba(0,0,0,0.02)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        sg.fillStyle = grad;
        sg.fillRect(0, 0, 128, 128);
        const shadowTex = new THREE.CanvasTexture(sc);
        const shadowGeo = new THREE.PlaneGeometry(SHOE_LEN * 1.0, SHOE_LEN * 0.5);

        const ring = new THREE.Group();
        scene.add(ring);
        // slots[i] is filled when shoe i has loaded
        const slots = shoes.map(() => null);

        // ---- layout: fit the FRONT shoe to `fit` of the width ----
        const elevRad = THREE.MathUtils.degToRad(elev);
        const lookY = SHOE_H * 0.4;
        const resize = () => {
          const w = stage.clientWidth;
          const h = stage.clientHeight;
          if (!w || !h) return;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          // keep the camera at a fixed distance and choose the field of view so the front
          // shoe is the size we want, whatever the screen shape
          const portrait = w < h * 1.1;
          const shoePx = (portrait ? w * 0.86 : Math.min(w * 0.6, h * 1.3)) * fit;
          const dist = distance;
          const visibleW = (SHOE_LEN * w) / shoePx; // world width the canvas must show
          camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(visibleW / (2 * dist * camera.aspect)));
          // camera looks at the front shoe, from slightly above
          camera.position.set(0, lookY + Math.sin(elevRad) * dist, radius + Math.cos(elevRad) * dist);
          camera.lookAt(0, lookY, radius);
          camera.updateProjectionMatrix();
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(stage);

        // ---- ring state ----
        // ringAngle: where the ring is now. targetK: which shoe slot we are heading for
        // (an unbounded integer, so wrapping round the ring is smooth).
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const mod = (k) => ((k % N) + N) % N;
        let targetK = active;
        let ringAngle = -active * STEP;
        let vel = 0;
        let dragging = false;
        api.current.idx = active;

        api.current.goTo = (a) => {
          if (dragging || a === mod(targetK)) return;
          const half = Math.floor(N / 2);
          const delta = mod(a - mod(targetK) + half) - half; // shortest way round
          targetK += delta;
          api.current.idx = a;
        };

        // ---- load the shoes: the front one first, then the rest, nearest first ----
        const loader = new GLTFLoader();
        const order = [...shoes.keys()].sort((a, b) => {
          const da = Math.min(mod(a - active), mod(active - a));
          const db = Math.min(mod(b - active), mod(active - b));
          return da - db;
        });
        const clock = new THREE.Clock();
        const now = () => performance.now() / 1000; // wall time, for fade-ins
        (async () => {
          for (const i of order) {
            if (disposed) return;
            try {
              const gltf = await loader.loadAsync(shoes[i].model);
              if (disposed) return;
              const model = gltf.scene;
              const box = new THREE.Box3().setFromObject(model);
              const size = box.getSize(new THREE.Vector3());
              const centre = box.getCenter(new THREE.Vector3());
              // centre on the pivot, bottom on the floor
              model.position.set(-centre.x, -box.min.y, -centre.z);
              const holder = new THREE.Group();
              holder.scale.setScalar(SHOE_LEN / size.x);
              holder.add(model);
              const mats = [];
              // 0 = full colour, 1 = grey; shared by every material of this shoe
              const gray = { value: UNSELECTED_GRAY };
              model.traverse((o) => {
                if (!o.isMesh) return;
                o.material = o.material.clone();
                o.material.envMap = envTex; // per-shoe light strength (scene.environment is one value)
                o.material.envMapIntensity = shoes[i].envIntensity ?? 1;
                o.material.side = THREE.FrontSide;
                // blend the final colour towards the shared ghost grey by `gray`
                o.material.onBeforeCompile = (shader) => {
                  shader.uniforms.uGray = gray;
                  shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', '#include <common>\nuniform float uGray;')
                    .replace(
                      '#include <dithering_fragment>',
                      `#include <dithering_fragment>
                      float ssLum = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));
                      vec3 ssGhost = vec3(${GHOST_LIGHT.toFixed(3)} - ${GHOST_DEPTH.toFixed(3)} * (1.0 - ssLum));
                      gl_FragColor.rgb = mix(gl_FragColor.rgb, ssGhost, uGray);`
                    );
                };
                o.material.customProgramCacheKey = () => `solesyndicate-gray-${GHOST_LIGHT}-${GHOST_DEPTH}`;
                mats.push(o.material);
              });
              const slot = new THREE.Group();
              slot.add(holder);
              const shadow = new THREE.Mesh(
                shadowGeo,
                new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
              );
              shadow.rotation.x = -Math.PI / 2;
              shadow.position.y = 0.004;
              slot.add(shadow);
              ring.add(slot);
              slots[i] = {
                slot,
                holder,
                mats,
                gray,
                shadow,
                xray: Boolean(shoes[i].xray),
                spin: 0,
                born: now(),
                phase: i * 1.7
              };
              slot.userData.index = i;
            } catch (err) {
              console.warn(`3D shoe "${shoes[i].id}" failed to load.`, err);
            }
          }
        })();

        // ---- interaction: drag spins the ring, release settles on a shoe ----
        const K = 0.0065; // radians of ring per pixel dragged
        let lastX = 0;
        let downX = 0;
        const ray = new THREE.Raycaster();
        const ndc = new THREE.Vector2();
        const settleOn = (k) => {
          targetK = k;
          const a = mod(k);
          if (a !== api.current.idx) {
            api.current.idx = a;
            onChangeRef.current?.(a);
          }
        };
        const onDown = (e) => {
          dragging = true;
          lastX = downX = e.clientX;
          vel = 0;
          canvas.setPointerCapture(e.pointerId);
          canvas.style.cursor = 'grabbing';
        };
        const onMove = (e) => {
          if (!dragging) return;
          const dx = e.clientX - lastX;
          lastX = e.clientX;
          ringAngle += dx * K;
          vel = vel * 0.5 + dx * K * 0.5;
        };
        const onUp = (e) => {
          if (!dragging) return;
          dragging = false;
          canvas.style.cursor = 'grab';
          if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
          const moved = Math.abs(e.clientX - downX);
          if (moved < 5 && e.type === 'pointerup') {
            // a tap: pick the shoe under the pointer and bring it to the front
            const r = canvas.getBoundingClientRect();
            ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
            ray.setFromCamera(ndc, camera);
            const hits = ray.intersectObjects(ring.children, true);
            let o = hits[0]?.object;
            while (o && o.userData.index === undefined) o = o.parent;
            if (o) {
              const half = Math.floor(N / 2);
              const cur = mod(Math.round(-ringAngle / STEP));
              settleOn(Math.round(-ringAngle / STEP) + (mod(o.userData.index - cur + half) - half));
              return;
            }
          }
          // flick: carry on a little with the release speed, then settle on the nearest shoe
          settleOn(Math.round(-(ringAngle + vel * 7) / STEP));
        };
        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('pointercancel', onUp);

        // ---- loop (skips frames while hidden or scrolled away) ----
        let onScreen = true;
        const io = new IntersectionObserver(([entry]) => {
          onScreen = entry.isIntersecting;
        });
        io.observe(stage);
        let frame = 0;
        let visible = false;
        let shown = false;
        const tick = () => {
          raf = requestAnimationFrame(tick);
          if (document.hidden || !onScreen) return;
          if (frame++ % 6 === 0) visible = isVisible(stage);
          if (!visible) return;

          const dt = Math.min(clock.getDelta(), 0.05);
          const t = clock.elapsedTime;
          if (!dragging) {
            const goal = -targetK * STEP;
            ringAngle += (goal - ringAngle) * Math.min(1, dt * (reduced ? 30 : 5));
            if (Math.abs(goal - ringAngle) < 0.0005) ringAngle = goal;
          }

          let drawn = false;
          for (let i = 0; i < N; i++) {
            const s = slots[i];
            if (!s) continue;
            drawn = true;
            const theta = i * STEP + ringAngle;
            s.slot.position.set(Math.sin(theta) * radius, 0, Math.cos(theta) * radius);
            // keep every shoe side-on like the front one (SIDE_TURN = 0), with only the idle sway
            const swayY = reduced ? 0 : Math.sin(t * 0.6 + s.phase) * sway;
            s.slot.rotation.y = theta * SIDE_TURN + swayY;
            // front = solid, the others fade only a little with distance round the ring;
            // new arrivals fade in
            const facing = 0.5 + 0.5 * Math.cos(theta);
            // colour only for the shoe at the front; the rest go grey
            const selected = THREE.MathUtils.smoothstep(facing, 0.82, 0.995);
            s.gray.value = UNSELECTED_GRAY * (1 - selected);
            // 360 spin: turn while it is the front shoe, otherwise ease back to side-on
            const spinning =
              !reduced && ((SPIN_SELECTED && selected > 0.9) || SPIN_OTHERS);
            if (spinning) {
              s.spin += (TAU / SPIN_SECONDS) * dt;
            } else {
              const home = Math.round(s.spin / TAU) * TAU; // nearest side-on pose
              s.spin += (home - s.spin) * Math.min(1, dt * 4);
            }
            s.holder.rotation.y = s.spin;
            const arrive = Math.min(1, (now() - s.born) / 0.6);
            const op =
              (BACK_OPACITY + (1 - BACK_OPACITY) * Math.pow(facing, 1.5)) * arrive;
            const solid = op > 0.995;
            for (const m of s.mats) {
              m.transparent = !solid;
              m.opacity = op;
              if (s.xray) {
                // X-ray look for shoes whose model is a single outer skin: while faded, draw
                // both sides of it and do not write depth, so the inside of the far wall
                // shows through like the other shoes' inner layers.
                m.side = solid ? THREE.FrontSide : THREE.DoubleSide;
                m.depthWrite = solid;
              } else {
                // write depth even while faded, so the shoe does not look scratchy / see-through
                m.depthWrite = true;
              }
            }
            s.shadow.material.opacity = op;
            s.slot.visible = op > 0.01;
          }
          if (!drawn) return;
          renderer.render(scene, camera);
          if (!shown) {
            shown = true;
            setReady(true);
          }
        };
        tick();

        cleanup = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          io.disconnect();
          canvas.removeEventListener('pointerdown', onDown);
          canvas.removeEventListener('pointermove', onMove);
          canvas.removeEventListener('pointerup', onUp);
          canvas.removeEventListener('pointercancel', onUp);
          ring.traverse((o) => {
            if (!o.isMesh) return;
            if (o.geometry !== shadowGeo) o.geometry.dispose();
            if (o.material.map !== shadowTex) o.material.map?.dispose();
            o.material.dispose();
          });
          shadowGeo.dispose();
          shadowTex.dispose();
          envTex.dispose();
          pmrem.dispose();
          renderer.dispose();
        };
      } catch (err) {
        // No WebGL or the model failed: the poster image simply stays.
        console.warn('3D shoes unavailable, showing the photo instead.', err);
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanup();
    };
    // the shoes and the camera are fixed for the life of the component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const current = shoes[active] ?? shoes[0];
  return (
    <div
      {...stageProps}
      className={`pt-shoe3d ${ready ? 'is-3d' : ''} ${className}`}
      ref={stageRef}
    >
      <img src={current.poster} alt={current.name ?? current.label} className="pt-shoe3d-poster" draggable="false" />
      <canvas
        ref={canvasRef}
        className="pt-shoe3d-canvas"
        role="img"
        aria-label={`${current.name ?? current.label}, 3D model. Drag sideways to browse the other sneakers.`}
      />
    </div>
  );
}