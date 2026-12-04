import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './portale.css';
import { ASSETS } from './assets';
import { loadImages } from './loadImages';
import { segment as seg } from './quad';
import Portal from './Portal';
import Preloader from './Preloader';
import HeroCopy from './HeroCopy';
import Ready from './Ready';

gsap.registerPlugin(ScrollTrigger);

// Motion numbers
const SCROLL_SCREENS = 1.5; // how many screens of scrolling the transition takes
const NAV_DARK_AT = 0.76;
const READY_FADE = [0.79, 0.81];
const READY_PLAY_AT = 0.8;
const READY_REVERSE_AT = 0.74;
const HERO_RISE = 120; // design px
const HERO_RISE_RANGE = [0.2, 0.8];

const blurIn = (blur = 10) => ({
  from: { opacity: 0, filter: `blur(${blur}px)` },
  to: { opacity: 1, filter: 'blur(0px)', duration: 0.6, ease: 'power2.out', clearProps: 'filter' }
});

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Pinned two-screen intro: photo + glass card -> portal -> second screen.
 * onTheme('light' | 'dark' | 'solid') tells the header which look to use.
 */
export default function Portale({ onTheme, onShop, onSell, onMore }) {
  const mainRef = useRef(null);
  const counterRef = useRef(null);
  const counterWrapRef = useRef(null);
  const wordmarkRef = useRef(null);
  const counterValue = useRef({ v: 0 });
  const stateRef = useRef({ scale: 0, face: 0, flash: 0, p: 0 });
  const [images, setImages] = useState(null); // { photo, hero, ready }

  // Links to "#" must not rewind the pinned page.
  useEffect(() => {
    const onClick = (e) => {
      if (e.target instanceof Element && e.target.closest('a[href="#"]')) e.preventDefault();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Loading: scroll lock, byte progress, fonts.
  useEffect(() => {
    let stale = false;
    const root = document.documentElement;
    history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    root.setAttribute('data-locked', '');

    const counter = counterValue.current;
    counter.v = 0;
    const write = () => {
      if (counterRef.current) {
        counterRef.current.textContent = String(Math.round(counter.v)).padStart(2, '0');
      }
    };
    const follow = gsap.quickTo(counter, 'v', { duration: 0.4, ease: 'power1.out', onUpdate: write });
    let best = 0;

    const fonts = Promise.all(
      ['300', '400', '500'].map((w) => document.fonts.load(`${w} 1em "Geist"`))
    ).catch(() => {});
    const imgs = loadImages([ASSETS.desert, ASSETS.heroShoe, ASSETS.readyShoe], (p) => {
      best = Math.max(best, p);
      follow(best * 90);
    });

    Promise.all([imgs, fonts]).then(([[photo, hero, ready]]) => {
      if (!stale) setImages({ photo, hero, ready });
    });

    // Failsafe: never leave the page locked, logged in or not, even if an asset is slow or fails.
    const failsafe = setTimeout(() => root.removeAttribute('data-locked'), 10000);

    return () => {
      stale = true;
      clearTimeout(failsafe);
      gsap.killTweensOf(counter);
      root.removeAttribute('data-locked');
    };
  }, []);

  // Intro timeline (t = 0 when everything has loaded).
  useEffect(() => {
    if (!images) return;
    const reduced = reducedMotion();
    const state = stateRef.current;
    const counter = counterValue.current;
    gsap.killTweensOf(counter);

    const ctx = gsap.context(() => {
      const main = mainRef.current;
      const q = (sel) => main.querySelector(sel);
      const nav = document.querySelector('[data-intro="nav"]');
      const media = q('[data-media]');
      const over = q('[data-over]');
      const badge = q('[data-intro="badge"]');
      const h1 = q('[data-intro="headline"]');
      const words = gsap.utils.toArray(h1.querySelectorAll('[data-word]'));
      const buttons = q('[data-intro="buttons"]');
      const lead = q('[data-intro="lead"]');
      const unlock = () => {
        document.documentElement.removeAttribute('data-locked');
        ScrollTrigger.refresh();
      };

      const tl = gsap.timeline();

      if (reduced) {
        state.scale = 1;
        state.face = 1;
        const targets = [media, over, badge, nav, buttons, lead].filter(Boolean);
        tl.set(h1, { opacity: 1 }, 0);
        tl.fromTo(targets, { opacity: 0 }, { opacity: 1, duration: 0.4, ease: 'power1.out' }, 0);
        tl.call(unlock, null, 0.4);
        return;
      }

      const write = () => {
        if (counterRef.current) {
          counterRef.current.textContent = String(Math.round(counter.v)).padStart(2, '0');
        }
      };
      tl.to(counter, { v: 100, duration: 0.5, ease: 'power1.out', onUpdate: write }, 0);
      tl.to(counterWrapRef.current, { opacity: 0, duration: 0.15, ease: 'power1.in' }, 0.5);
      tl.fromTo(state, { scale: 0 }, { scale: 1, duration: 0.85, ease: 'power2.out' }, 0.6);
      tl.to(wordmarkRef.current, { opacity: 0, duration: 0.4, ease: 'power1.out' }, 0.7);
      tl.to(state, { keyframes: { face: [0, 0.8, 0.15, 1, 0.55, 1] }, duration: 0.45, ease: 'none' }, 1.05);
      tl.to(state, { keyframes: { flash: [0, 1, 0] }, duration: 0.7, ease: 'power1.out' }, 1.05);

      const b = blurIn();
      tl.fromTo(badge, b.from, b.to, 1.1);
      if (nav) {
        const n = blurIn(8);
        tl.fromTo(nav, n.from, n.to, 1.15);
      }
      tl.set(h1, { opacity: 1 }, 1.25);
      tl.fromTo(
        words,
        { opacity: 0, filter: 'blur(12px)', yPercent: 25 },
        { opacity: 1, filter: 'blur(0px)', yPercent: 0, duration: 0.7, ease: 'power2.out', stagger: 0.09, clearProps: 'filter,transform' },
        1.25
      );
      const bt = blurIn();
      tl.fromTo(buttons, bt.from, bt.to, 1.55);
      const ld = blurIn();
      tl.fromTo(lead, ld.from, ld.to, 1.85);
      tl.call(unlock, null, 2.3);
    }, mainRef);

    // Failsafe: if the intro timeline is interrupted, still unlock scrolling.
    const introFailsafe = setTimeout(() => {
      document.documentElement.removeAttribute('data-locked');
      ScrollTrigger.refresh();
    }, 5000);

    return () => {
      clearTimeout(introFailsafe);
      ctx.revert();
    };
  }, [images]);

  // Scroll transition (pin) + second screen reveal.
  useEffect(() => {
    if (!images) return;
    const reduced = reducedMotion();
    const state = stateRef.current;
    ScrollTrigger.config({ ignoreMobileResize: true });

    const ctx = gsap.context((self) => {
      const main = mainRef.current;
      const q = (sel) => main.querySelector(sel);
      const qa = (sel) => gsap.utils.toArray(main.querySelectorAll(sel));
      const hero = q('[data-hero-copy]');
      const ready = q('[data-ready-section]');
      const r = (name) => q(`[data-ready="${name}"]`);
      const content = ['card', 'line1', 'line2', 'wordmark', 'more', 'text', 'button', 'scroll'].map(r);

      let dark = false;
      let solid = false;
      const emit = () => onTheme(solid ? 'solid' : dark ? 'dark' : 'light');

      const setReady = (amount) => {
        ready.style.opacity = String(amount);
        ready.style.visibility = amount === 0 ? 'hidden' : 'visible';
      };

      // ---- M4: the second screen's reveal (paused, played by the scroll) ----
      let reveal = null;
      let revealed = false;
      let shown = false;
      if (!reduced) {
        const b = (el, at) => {
          const x = blurIn();
          reveal.fromTo(el, x.from, x.to, at);
        };
        const wordsOf = (el) => gsap.utils.toArray(el.querySelectorAll('[data-word]'));
        const wordTween = {
          from: { opacity: 0, filter: 'blur(12px)', yPercent: 25 },
          to: { opacity: 1, filter: 'blur(0px)', yPercent: 0, duration: 0.7, ease: 'power2.out', stagger: 0.09, clearProps: 'filter,transform' }
        };
        reveal = gsap.timeline({ paused: true });
        reveal.to(r('card'), { opacity: 1, duration: 0.5, ease: 'power1.out' }, 0);
        reveal.fromTo(
          r('float'),
          { rotationY: -70, rotation: 18, scale: 0.75, filter: 'blur(16px) brightness(1.6)' },
          { rotationY: 0, rotation: 0, scale: 1, filter: 'blur(0px) brightness(1)', duration: 1.4, ease: 'power3.out', clearProps: 'filter' },
          0
        );
        reveal.set(r('line1'), { opacity: 1 }, 0.15);
        reveal.fromTo(wordsOf(r('line1')), wordTween.from, wordTween.to, 0.15);
        reveal.set(r('line2'), { opacity: 1 }, 0.3);
        reveal.fromTo(wordsOf(r('line2')), wordTween.from, wordTween.to, 0.3);
        reveal.to(r('wordmark'), { opacity: 1, duration: 1, ease: 'power1.out' }, 0.4);
        b(r('more'), 0.55);
        b(r('text'), 0.65);
        b(r('button'), 0.75);
        b(r('scroll'), 0.9);

        // Card floats, and tilts towards the pointer.
        const img = r('tilt');
        gsap.set(img, { transformPerspective: 1200 });
        gsap.fromTo(
          img,
          { yPercent: 0.75, rotation: -0.75 },
          { yPercent: -0.75, rotation: 0.75, duration: 3.2, ease: 'sine.inOut', yoyo: true, repeat: -1 }
        );
        const rx = gsap.quickTo(img, 'rotationY', { duration: 0.8, ease: 'power2.out' });
        const ry = gsap.quickTo(img, 'rotationX', { duration: 0.8, ease: 'power2.out' });
        const onMove = (e) => {
          rx((e.clientX / innerWidth - 0.5) * 2 * 8);
          ry(-(e.clientY / innerHeight - 0.5) * 2 * 6);
        };
        window.addEventListener('pointermove', onMove);
        self.add(() => () => window.removeEventListener('pointermove', onMove));
      }

      // ---- M3: scroll-driven progress ----
      const proxy = { p: 0 };
      const onUpdate = () => {
        const p = proxy.p;
        state.p = reduced ? 0 : p;

        if (reduced) {
          const amount = seg(p, 0.3, 0.6);
          setReady(amount);
          const full = amount === 1;
          if (full !== shown) {
            shown = full;
            gsap.to(content, { opacity: full ? 1 : 0, duration: 0.4, ease: 'power1.out', overwrite: 'auto' });
          }
          dark = full;
          emit();
          return;
        }

        const rise = seg(p, HERO_RISE_RANGE[0], HERO_RISE_RANGE[1]);
        hero.style.transform = `translateY(calc(${-HERO_RISE * rise} * var(--u)))`;
        setReady(seg(p, READY_FADE[0], READY_FADE[1]));
        dark = p >= NAV_DARK_AT;
        emit();
        if (p >= READY_PLAY_AT && !revealed) {
          revealed = true;
          reveal.timeScale(1).play();
        } else if (p < READY_REVERSE_AT && revealed) {
          revealed = false;
          reveal.timeScale(2).reverse();
        }
      };

      const tween = gsap.to(proxy, {
        p: 1,
        ease: 'none',
        onUpdate,
        scrollTrigger: {
          trigger: main,
          start: 'top top',
          end: () => '+=' + innerHeight * SCROLL_SCREENS,
          pin: true,
          scrub: reduced ? true : 0.6,
          invalidateOnRefresh: true
        }
      });

      // Past the pinned area the header gets a solid white bar so it stays readable.
      const st = tween.scrollTrigger;
      const onScroll = () => {
        const next = window.scrollY > st.end - 2;
        if (next !== solid) {
          solid = next;
          emit();
        }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      self.add(() => () => window.removeEventListener('scroll', onScroll));
      emit();
    }, mainRef);

    return () => ctx.revert();
  }, [images, onTheme]);

  return (
    <div className="pt-root" id="top-hero">
      <main className="pt-main" ref={mainRef}>
        <Preloader counterRef={counterRef} counterWrapRef={counterWrapRef} wordmarkRef={wordmarkRef} />
        {images && <Portal state={stateRef.current} photo={images.photo} shoe={images.hero} />}
        <HeroCopy onShop={onShop} onSell={onSell} />
        {images && <Ready shoeImage={images.ready} onMore={onMore} onStart={onSell} />}
      </main>
    </div>
  );
}