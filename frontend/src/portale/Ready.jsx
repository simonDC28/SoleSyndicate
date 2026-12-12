import { useEffect, useRef, useState } from 'react';
import Words from './Words';
import Wordmark from './Wordmark';
import ShoeCarousel from './ShoeCarousel';
import sambaModel from '../assets/portale/samba.glb?url';
import sambaPoster from '../assets/portale/samba-poster.png';
import cloudmonsterModel from '../assets/portale/cloudmonster.glb?url';
import cloudmonsterPoster from '../assets/portale/cloudmonster-poster.png';
import dunkModel from '../assets/portale/dunk.glb?url';
import dunkPoster from '../assets/portale/dunk-poster.png';
import vansModel from '../assets/portale/vans-slip-on.glb?url';
import vansPoster from '../assets/portale/vans-slip-on-poster.png';
import pumaModel from '../assets/portale/puma-suede.glb?url';
import pumaPoster from '../assets/portale/puma-suede-poster.png';
import { ASSETS } from './assets';
import { COPY } from './copy';

// how long each sneaker stays in front before the ring turns to the next one
const ROTATE_MS = 6500;

export default function Ready({ onMore, onStart }) {
  const shoes = [
    { id: 'samba', label: 'Adidas', name: 'Adidas Samba', model: sambaModel, poster: sambaPoster, envIntensity: 1, xray: true },
    {
      id: 'cloudmonster',
      label: 'On Cloud',
      name: 'On Cloudmonster',
      model: cloudmonsterModel,
      poster: cloudmonsterPoster,
      envIntensity: 0.3 // white shoe: less light so its shape shows on the white page
    },
    {
      id: 'dunk',
      label: 'Nike',
      name: 'Nike Dunk Low',
      model: dunkModel,
      poster: dunkPoster,
      envIntensity: 0.35
    },
    {
      id: 'vans-slip-on',
      label: 'Vans',
      name: 'Vans Classic Slip-On',
      model: vansModel,
      poster: vansPoster,
      envIntensity: 0.3 // mostly white upper and sole
    },
    {
      id: 'puma-suede',
      label: 'Puma',
      name: 'Puma Suede Classic',
      model: pumaModel,
      poster: pumaPoster,
      envIntensity: 0.5 // navy suede with a white sole and formstripe
    }
  ];
  const [active, setActive] = useState(0);
  const cardRef = useRef(null);
  const hovering = useRef(false);
  const switchRef = useRef(null);

  // Auto-turn the ring to the next sneaker. Pauses while the person is dragging (so the
  // drag is never interrupted), while the tab is hidden and while this screen is not
  // showing. Dragging or clicking a button restarts the timer because `active` changes.
  useEffect(() => {
    const id = setInterval(() => {
      if (hovering.current || document.hidden) return;
      const section = cardRef.current?.closest('[data-ready-section]');
      if (!section || getComputedStyle(section).visibility === 'hidden') return;
      setActive((i) => (i + 1) % shoes.length);
    }, ROTATE_MS);
    return () => clearInterval(id);
  }, [active]);

  // keep the active button visible when the switcher scrolls sideways (small screens)
  useEffect(() => {
    const bar = switchRef.current;
    const btn = bar?.children[active];
    if (!bar || !btn) return;
    bar.scrollTo({
      left: btn.offsetLeft - (bar.clientWidth - btn.offsetWidth) / 2,
      behavior: 'smooth'
    });
  }, [active]);

  return (
    <section className="pt-ready" data-ready-section aria-label="Everything ready">
      <div className="pt-ready-wordmark" data-ready="wordmark">
        <Wordmark text={COPY.wordmark} />
      </div>

      <div
        className="pt-ready-card"
        data-ready="card"
        ref={cardRef}
        onPointerDown={() => {
          hovering.current = true;
        }}
        onPointerUp={() => {
          hovering.current = false;
        }}
        onPointerCancel={() => {
          hovering.current = false;
        }}
      >
        <div className="pt-ready-float" data-ready="float">
          {/* the page's float/tilt animation is bound to this element once, so it must stay
              mounted; the 3D ring inside it turns between the sneakers. The stage fills the whole
              screen so the sneakers are never cut off by a box. */}
          <div className="pt-ready-tilt" data-ready="tilt">
            <ShoeCarousel
              shoes={shoes}
              active={active}
              onChange={setActive}
              className="pt-ready-stage"
            />
          </div>
        </div>

        <div className="pt-shoe-switch" ref={switchRef} role="group" aria-label="Choose a sneaker">
          {shoes.map((item, i) => (
            <button
              key={item.id}
              type="button"
              className={`pt-shoe-switch-btn ${i === active ? 'is-active' : ''}`}
              aria-pressed={i === active}
              aria-label={item.name ?? item.label}
              title={item.name ?? item.label}
              onClick={() => setActive(i)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <h2 className="pt-h2" aria-label={`${COPY.readyTop} ${COPY.readyBottom}`}>
        <span className="pt-h2-line pt-h2-top" aria-hidden="true" data-ready="line1">
          <Words text={COPY.readyTop} className="pt-word" />
        </span>
        <span className="pt-h2-line pt-h2-bottom" aria-hidden="true" data-ready="line2">
          <Words text={COPY.readyBottom} className="pt-word" />
        </span>
      </h2>

      <button type="button" className="pt-more" data-ready="more" onClick={onMore}>
        <img src={ASSETS.iconPlus} alt="" width="23" height="23" />
        <span className="pt-ui pt-trim">{COPY.more}</span>
      </button>

      <p className="pt-ready-text pt-body pt-trim" data-ready="text">
        {COPY.readyText}
      </p>

      <button type="button" className="pt-btn pt-btn-dark pt-ready-button" data-ready="button" onClick={onStart}>
        <span className="pt-small pt-trim">{COPY.readyButton}</span>
      </button>

      <div className="pt-scroll-hint pt-body pt-trim" data-ready="scroll">
        {COPY.scroll}
      </div>
    </section>
  );
}