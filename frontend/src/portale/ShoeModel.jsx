import { useEffect, useRef, useState } from 'react';

const TAU = Math.PI * 2;

const defaultVisible = (stage) => getComputedStyle(stage).visibility !== 'hidden';

/**
 * A sneaker as a real 3D model. The photo (`poster`) stays underneath until the model is
 * ready, and is the fallback when WebGL is unavailable. Drag to spin; it eases back to its
 * resting angle. three.js and the .glb load lazily so they never block the intro.
 *
 * model      URL of the .glb
 * rest       resting turn: { yaw } in radians (0 = side view, toe on the left)
 * elev       camera height above the shoe, degrees
 * fit        share of the canvas width the shoe's silhouette fills
 * sway       idle left/right sway in radians (0 = none)
 * shadow     draw a soft contact shadow under the sole
 * envIntensity  strength of the image-based light (1 = default; lower for bright white shoes)
 * isVisible  (stageEl) => boolean, so hidden screens do not burn frames
 */
export default function ShoeModel({
  model,
  poster,
  alt = '',
  className = '',
  stageProps = {},
  rest = { yaw: 0 },
  elev = 11,
  fit = 0.86,
  sway = 0.32,
  shadow = true,
  envIntensity = 1,
  isVisible = defaultVisible
}) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return undefined;

    let disposed = false;
    let raf = 0;
    let cleanup = () => {};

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
        scene.environment = envTex;
        scene.environmentIntensity = envIntensity;

        const key = new THREE.DirectionalLight(0xffffff, 0.55);
        key.position.set(-2.5, 3.5, 3);
        scene.add(key, new THREE.HemisphereLight(0xffffff, 0xb9b2aa, 0.15));

        const camera = new THREE.PerspectiveCamera(24, 16 / 9, 0.1, 50);
        const gltf = await new GLTFLoader().loadAsync(model);
        if (disposed) return;

        const shoe = gltf.scene;
        const box = new THREE.Box3().setFromObject(shoe);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        shoe.position.sub(center); // centre on the pivot so it spins in place
        shoe.traverse((o) => {
          if (o.isMesh) {
            o.material.envMapIntensity = 0.3;
            o.material.side = THREE.FrontSide;
          }
        });
        const pivot = new THREE.Group();
        pivot.add(shoe);
        scene.add(pivot);

        // a light sample of the shoe's points, used to fit the camera to its real outline
        const sample = [];
        shoe.updateMatrixWorld(true);
        shoe.traverse((o) => {
          if (!o.isMesh) return;
          const pos = o.geometry.attributes.position;
          const step = Math.max(1, Math.floor(pos.count / 2500));
          for (let i = 0; i < pos.count; i += step) {
            sample.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld));
          }
        });

        let shadowMesh = null;
        let shadowTex = null;
        if (shadow) {
          const c = document.createElement('canvas');
          c.width = c.height = 128;
          const g = c.getContext('2d');
          const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
          grad.addColorStop(0, 'rgba(0,0,0,0.34)');
          grad.addColorStop(0.45, 'rgba(0,0,0,0.12)');
          grad.addColorStop(0.8, 'rgba(0,0,0,0.02)');
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          g.fillStyle = grad;
          g.fillRect(0, 0, 128, 128);
          shadowTex = new THREE.CanvasTexture(c);
          shadowMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(size.x * 1.0, size.x * 0.5),
            new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
          );
          shadowMesh.rotation.x = -Math.PI / 2;
          shadowMesh.position.y = -size.y / 2 - size.y * 0.04;
          scene.add(shadowMesh);
        }

        const elevRad = THREE.MathUtils.degToRad(elev);
        const lookY = -size.y * 0.04;
        const tmp = new THREE.Vector3();
        const resize = () => {
          const w = stage.clientWidth;
          const h = stage.clientHeight;
          if (!w || !h) return;
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.setSize(w, h, false);
          camera.aspect = w / h;

          // fit: place the camera so the resting silhouette fills `fit` of the width
          pivot.rotation.set(0, rest.yaw, 0);
          pivot.updateMatrixWorld(true);
          let dist = size.x * 2;
          for (let pass = 0; pass < 4; pass++) {
            camera.position.set(0, Math.sin(elevRad) * dist, Math.cos(elevRad) * dist);
            camera.lookAt(0, lookY, 0);
            camera.updateProjectionMatrix();
            camera.updateMatrixWorld(true);
            let minX = Infinity;
            let maxX = -Infinity;
            let minY = Infinity;
            let maxY = -Infinity;
            for (const p of sample) {
              tmp.copy(p).applyMatrix4(pivot.matrixWorld).project(camera);
              if (tmp.x < minX) minX = tmp.x;
              if (tmp.x > maxX) maxX = tmp.x;
              if (tmp.y < minY) minY = tmp.y;
              if (tmp.y > maxY) maxY = tmp.y;
            }
            const k = Math.max((maxX - minX) / (2 * fit), (maxY - minY) / (2 * 0.9));
            dist *= k;
          }
          camera.position.set(0, Math.sin(elevRad) * dist, Math.cos(elevRad) * dist);
          camera.lookAt(0, lookY, 0);
          camera.updateProjectionMatrix();
        };
        resize();
        const ro = new ResizeObserver(resize);
        ro.observe(stage);

        // ---- interaction: drag to spin, eases back to the resting angle ----
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        let userYaw = 0;
        let vel = 0;
        let dragging = false;
        let lastX = 0;
        const onDown = (e) => {
          dragging = true;
          lastX = e.clientX;
          vel = 0;
          canvas.setPointerCapture(e.pointerId);
          canvas.style.cursor = 'grabbing';
        };
        const onMove = (e) => {
          if (!dragging) return;
          const dx = e.clientX - lastX;
          lastX = e.clientX;
          userYaw += dx * 0.011;
          vel = dx * 0.011;
        };
        const onUp = (e) => {
          dragging = false;
          canvas.style.cursor = 'grab';
          if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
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
        const clock = new THREE.Clock();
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
            userYaw += vel;
            vel *= 0.94;
            if (Math.abs(vel) < 0.002) {
              const home = Math.round(userYaw / TAU) * TAU;
              userYaw += (home - userYaw) * Math.min(1, dt * 2.2);
            }
          }
          const s = reduced ? 0 : Math.sin(t * 0.6) * sway;
          pivot.rotation.y = rest.yaw + userYaw + s;
          pivot.rotation.x = reduced ? 0 : Math.sin(t * 0.45) * 0.03;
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
          shoe.traverse((o) => {
            if (o.isMesh) {
              o.geometry.dispose();
              o.material.map?.dispose();
              o.material.dispose();
            }
          });
          shadowMesh?.geometry.dispose();
          shadowMesh?.material.dispose();
          shadowTex?.dispose();
          envTex.dispose();
          pmrem.dispose();
          renderer.dispose();
        };
      } catch (err) {
        // No WebGL or the model failed: the poster image simply stays.
        console.warn('3D shoe unavailable, showing the photo instead.', err);
      }
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanup();
    };
    // the model and pose are fixed for the life of the component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      {...stageProps}
      className={`pt-shoe3d ${ready ? 'is-3d' : ''} ${className}`}
      ref={stageRef}
    >
      <img src={poster} alt={alt} className="pt-shoe3d-poster" draggable="false" />
      <canvas
        ref={canvasRef}
        className="pt-shoe3d-canvas"
        {...(alt
          ? { role: 'img', 'aria-label': `${alt}, 3D model. Drag to rotate.` }
          : { 'aria-hidden': 'true' })}
      />
    </div>
  );
}