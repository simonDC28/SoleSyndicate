import { useEffect, useState } from 'react';
import './ScanProgressBar.css';

const SCAN_TIME_KEY = 'ss_photo_scan_ms';
const DEFAULT_ESTIMATE_MS = 12000;

function readEstimateMs() {
  try {
    const saved = Number(localStorage.getItem(SCAN_TIME_KEY));
    if (saved >= 2000 && saved <= 60000) return saved;
  } catch {
    /* use the default */
  }
  return DEFAULT_ESTIMATE_MS;
}

// Progress bar with "About Ns left" and "m:ss elapsed" while a photo is scanned.
export default function ScanProgressBar({ active }) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [estimateMs, setEstimateMs] = useState(DEFAULT_ESTIMATE_MS);

  useEffect(() => {
    if (!active) return undefined;
    const startedAt = Date.now();
    const estimate = readEstimateMs();
    setEstimateMs(estimate);
    setElapsedMs(0);
    const timer = setInterval(() => setElapsedMs(Date.now() - startedAt), 200);
    return () => {
      clearInterval(timer);
      const took = Date.now() - startedAt;
      if (took >= 2000) {
        try {
          localStorage.setItem(
            SCAN_TIME_KEY,
            String(Math.round(estimate * 0.5 + took * 0.5))
          );
        } catch {
          /* estimate just stays as it was */
        }
      }
    };
  }, [active]);

  if (!active) return null;

  const elapsedSec = Math.floor(elapsedMs / 1000);
  const leftSec = Math.max(1, Math.ceil((estimateMs - elapsedMs) / 1000));
  const slow = elapsedMs > estimateMs;
  // Fills quickly at first, then slows so it never claims to be done early.
  const pct = Math.min(
    95,
    Math.round(100 * (1 - Math.exp((-1.6 * elapsedMs) / estimateMs)))
  );

  return (
    <div className="scan-progress" role="status" aria-live="polite">
      <div className="scan-progress-track">
        <div className="scan-progress-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="scan-progress-row">
        <span>{slow ? 'Taking a little longer than usual…' : `About ${leftSec}s left`}</span>
        <span>
          {Math.floor(elapsedSec / 60)}:{String(elapsedSec % 60).padStart(2, '0')} elapsed
        </span>
      </div>
    </div>
  );
}