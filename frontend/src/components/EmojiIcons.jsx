import { useEffect, useState } from 'react';
import checkIcon from '../assets/check.png';
import crossIcon from '../assets/remove.png';
import bookingIcon from '../assets/booking.png';
import { cloudinaryIcon } from '../services/cloudinary';

// ✅, ❌ and 📬 are drawn as SoleSyndicate icons instead of the system emoji.
// Messages keep the emoji in their saved text (so old chats and the order logic still work);
// only what is shown changes. The icons take the colour of the text around them.
//
// The icons load from Cloudinary (folder solesyndicate/icons: check.png, remove.png,
// booking.png). Until Cloudinary is set up in .env, the copies in src/assets are used.
const EMOJI_RE = /(✅|❌|\u{1F4EC}\uFE0F?)/gu;
const ICONS = {
  '✅': { src: cloudinaryIcon('check.png', checkIcon), fallback: checkIcon, label: 'Done' },
  '❌': { src: cloudinaryIcon('remove.png', crossIcon), fallback: crossIcon, label: 'Cancelled' },
  '\u{1F4EC}': {
    src: cloudinaryIcon('booking.png', bookingIcon),
    fallback: bookingIcon,
    label: 'Order received',
  },
};

// Starts with the copy that ships in src/assets (always works) and switches to the Cloudinary
// copy only once that file has really loaded. So a wrong cloud name, or an icon that was never
// uploaded to Cloudinary, can never leave a blank space where the icon should be.
const loadedUrls = new Map(); // url -> true / false, so each icon is only checked once
function useIconSrc(remote, fallback) {
  const [src, setSrc] = useState(
    remote !== fallback && loadedUrls.get(remote) === true ? remote : fallback
  );
  useEffect(() => {
    if (remote === fallback || loadedUrls.has(remote)) return undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      loadedUrls.set(remote, true);
      if (!cancelled) setSrc(remote);
    };
    img.onerror = () => loadedUrls.set(remote, false);
    img.src = remote;
    return () => {
      cancelled = true;
    };
  }, [remote, fallback]);
  return src;
}

function EmojiIcon({ icon }) {
  const src = useIconSrc(icon.src, icon.fallback);
  return (
    <span
      className="ss-emoji"
      role="img"
      aria-label={icon.label}
      style={{ '--ss-icon': `url(${src})` }}
    />
  );
}

export function EmojiText({ text }) {
  const parts = String(text ?? '').split(EMOJI_RE);
  return parts.map((part, i) => {
    // The emoji can arrive with or without the invisible emoji selector (U+FE0F).
    const icon = ICONS[part.replace(/\uFE0F/g, '')];
    return icon ? <EmojiIcon key={i} icon={icon} /> : part;
  });
}