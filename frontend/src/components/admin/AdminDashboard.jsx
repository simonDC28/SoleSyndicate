import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../middleware/supabaseClient';
import { DEFAULT_PRODUCTS, fetchFreeShoeCatalog } from '../../data/storeData';
import './admin.css';

// Only this account sees the dashboard. The real lock is in the database
// (supabase/migrations/202612110001_admin_analytics.sql): even if someone edits
// this file in their browser, the database refuses to send them any numbers.
const ADMIN_EMAIL = 'solesyndicateadmin@gmail.com';

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const compactPeso = (n) => {
  const v = Number(n || 0);
  if (v >= 1_000_000) return `₱${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `₱${(v / 1_000).toFixed(v >= 10_000 ? 0 : 1)}K`;
  return `₱${Math.round(v)}`;
};
const shortDay = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
// "AWAITING_SHIPMENT" -> "Awaiting shipment". Short codes like COD or GCASH stay in capitals.
const pretty = (s) => {
  const raw = String(s || '');
  if (/^[A-Z]{2,5}$/.test(raw)) return raw;
  return raw
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
};
const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || '?';
const sumOf = (list, key = 'value') =>
  (list || []).reduce((t, d) => t + (Number(d[key]) || 0), 0);
const hasValues = (list) => (list || []).some((d) => Number(d.value) > 0);
const hasRows = (list) => (list || []).length > 0;

const PALETTE = ['#f5a300', '#111827', '#fcd34d', '#9ca3af', '#fde68a', '#d1d5db'];

/* ---------- icons ---------- */
const ICONS = {
  grid: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />,
  bag: <path d="M6 8h12l-1 12H7L6 8zM9 8V6.5a3 3 0 0 1 6 0V8" />,
  shoe: <path d="M3 16.5V13l4.5-1.5L10 9l2 2.5 5 1.5c2 .5 4 1.5 4 3.5v1H3z" />,
  users: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.2A6.5 6.5 0 0 1 21.5 20" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9 6.8 19.7l1-5.9L3.5 9.7l5.9-.8L12 3.5z" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4" />,
  store: <path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6" />,
  out: <path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
};
function Ico({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/* ---------- charts (plain SVG, no chart library) ---------- */

// Smooth line through the points (Catmull-Rom turned into Bezier curves).
function smoothPath(pts) {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]},${pts[0][1]}` : '';
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}
function niceMax(v) {
  if (v <= 0) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function AreaChart({ data, valueKey = 'value', format = num, axisFormat = num, id = 'a' }) {
  const [hover, setHover] = useState(null);
  if (!data || data.length === 0) return <p className="adm-empty">No data yet.</p>;
  const W = 720;
  const H = 270;
  const L = 56;
  const R = 14;
  const T = 26;
  const B = 30;
  const values = data.map((d) => Number(d[valueKey]) || 0);
  const max = niceMax(Math.max(...values));
  const x = (i) => L + (data.length === 1 ? (W - L - R) / 2 : (i * (W - L - R)) / (data.length - 1));
  const y = (v) => T + (H - T - B) * (1 - v / max);
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = smoothPath(pts);
  const area = `${line} L${x(values.length - 1)},${H - B} L${x(0)},${H - B} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const every = Math.max(1, Math.ceil(data.length / 7));
  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(p[0] - px) < Math.abs(pts[best][0] - px)) best = i;
    });
    setHover(best);
  };
  const h = hover !== null ? hover : null;
  return (
    <svg
      className="adm-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      onMouseMove={onMove}
      onMouseLeave={() => setHover(null)}
    >
      <defs>
        <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f5a300" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#f5a300" stopOpacity="0" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <g key={t}>
          <line className="adm-grid-line" x1={L} x2={W - R} y1={y(max * t)} y2={y(max * t)} />
          <text className="adm-axis" x={L - 10} y={y(max * t) + 3} textAnchor="end">
            {axisFormat(max * t)}
          </text>
        </g>
      ))}
      <path d={area} fill={`url(#fill-${id})`} />
      <path d={line} fill="none" stroke="#f5a300" strokeWidth="2.5" strokeLinecap="round" />
      {data.map((d, i) =>
        i % every === 0 ? (
          <text key={d.day || i} className="adm-axis" x={x(i)} y={H - 8} textAnchor="middle">
            {d.day ? shortDay(d.day) : d.label}
          </text>
        ) : null
      )}
      {h !== null && (
        <g>
          <line className="adm-hover-line" x1={pts[h][0]} x2={pts[h][0]} y1={T} y2={H - B} />
          <circle cx={pts[h][0]} cy={pts[h][1]} r="5" fill="#ffffff" stroke="#f5a300" strokeWidth="3" />
          <g transform={`translate(${Math.min(Math.max(pts[h][0], 60), W - 60)},${Math.max(pts[h][1] - 14, 18)})`}>
            <rect x="-48" y="-22" width="96" height="24" rx="12" fill="#111827" />
            <text x="0" y="-6" textAnchor="middle" className="adm-tip">
              {format(values[h])}
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}

function BarChart({ data, color = '#f5a300', format = num }) {
  if (!data || data.length === 0) return <p className="adm-empty">No data yet.</p>;
  const W = 640;
  const H = 200;
  const padB = 24;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  const bw = W / data.length;
  const every = Math.max(1, Math.ceil(data.length / 8));
  return (
    <svg className="adm-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {data.map((d, i) => {
        const v = Number(d.value) || 0;
        const h = ((H - padB - 14) * v) / max;
        return (
          <g key={d.day || d.label || i}>
            <rect
              x={i * bw + bw * 0.14}
              y={H - padB - h}
              width={Math.max(3, bw * 0.72)}
              height={Math.max(v > 0 ? 3 : 0, h)}
              rx="4"
              fill={color}
            >
              <title>{`${d.day ? shortDay(d.day) : d.label}: ${format(v)}`}</title>
            </rect>
            {i % every === 0 && (
              <text className="adm-axis" x={i * bw + bw / 2} y={H - 7} textAnchor="middle">
                {d.day ? shortDay(d.day) : d.label}
              </text>
            )}
          </g>
        );
      })}
      <line className="adm-baseline" x1="0" x2={W} y1={H - padB} y2={H - padB} />
    </svg>
  );
}

function Sparkline({ values, stroke, id }) {
  if (!values || values.length < 2) return <span className="adm-spark-empty" />;
  const W = 120;
  const H = 44;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i * W) / (values.length - 1), H - 4 - ((H - 10) * v) / max]);
  const line = smoothPath(pts);
  return (
    <svg className="adm-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs>
        <linearGradient id={`sp-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.4" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${W},${H} L0,${H} Z`} fill={`url(#sp-${id})`} />
      <path d={line} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function Donut({ data, centerValue, centerLabel, pretty: prettify = false }) {
  const rows = (data || []).filter((d) => Number(d.value) > 0);
  const total = sumOf(rows);
  if (total === 0) return <p className="adm-empty">No data yet.</p>;
  const R = 62;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="adm-donut">
      <div className="adm-donut-ring">
        <svg viewBox="0 0 160 160" aria-hidden="true">
          <circle cx="80" cy="80" r={R} fill="none" stroke="#f3f4f6" strokeWidth="20" />
          {rows.map((d, i) => {
            const len = (Number(d.value) / total) * C;
            const el = (
              <circle
                key={d.label}
                cx="80"
                cy="80"
                r={R}
                fill="none"
                stroke={PALETTE[i % PALETTE.length]}
                strokeWidth="20"
                strokeDasharray={`${Math.max(0, len - 2)} ${C - Math.max(0, len - 2)}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 80 80)"
              />
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="adm-donut-center">
          <strong>{centerValue ?? num(total)}</strong>
          <span>{centerLabel}</span>
        </div>
      </div>
      <ul className="adm-legend">
        {rows.slice(0, 6).map((d, i) => (
          <li key={d.label}>
            <i style={{ background: PALETTE[i % PALETTE.length] }} />
            <span>{prettify ? pretty(d.label) : d.label}</span>
            <b>{Math.round((Number(d.value) / total) * 100)}%</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HBars({ data, format = num, pretty: prettify = false }) {
  const max = Math.max(1, ...(data || []).map((d) => Number(d.value) || 0));
  return (
    <ul className="adm-hbars">
      {(data || []).map((d) => (
        <li key={d.label}>
          <span className="adm-hbar-label" title={d.label}>
            {prettify ? pretty(d.label) : d.label}
          </span>
          <span className="adm-hbar-track">
            <span className="adm-hbar-fill" style={{ width: `${(Number(d.value) / max) * 100}%` }} />
          </span>
          <span className="adm-hbar-value">{format(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- building blocks ---------- */

function Card({ title, sub, action, children, className = '' }) {
  return (
    <section className={`adm-card ${className}`}>
      <header>
        <h3>{title}</h3>
        {action || (sub && <span>{sub}</span>)}
      </header>
      {children}
    </section>
  );
}

function Kpi({ label, value, note, spark, dark, id }) {
  return (
    <div className={`adm-kpi ${dark ? 'dark' : ''}`}>
      <div className="adm-kpi-top">
        <span className="adm-kpi-label">{label}</span>
      </div>
      <strong>{value}</strong>
      <span className="adm-kpi-note">{note}</span>
      <Sparkline values={spark} stroke={dark ? '#f5a300' : '#f5b84a'} id={id} />
    </div>
  );
}

function StatusChip({ status }) {
  const s = String(status || '').toUpperCase();
  const tone = ['DELIVERED', 'COMPLETED'].includes(s)
    ? 'ok'
    : ['CANCELLED', 'REFUNDED', 'PAYMENT_FAILED'].includes(s)
    ? 'bad'
    : ['UNPAID', 'PENDING'].includes(s)
    ? 'warn'
    : 'info';
  return <span className={`adm-chip ${tone}`}>{pretty(status)}</span>;
}

function Table({ columns, rows, empty = 'Nothing yet.' }) {
  if (!rows || rows.length === 0) return <p className="adm-empty">{empty}</p>;
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} className={c.right ? 'right' : ''}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.id || r.order_number || r.email || r.created_at || i}>
              {columns.map((c) => (
                <td key={c.label} className={c.right ? 'right' : ''}>
                  {c.render ? c.render(r) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PersonList({ rows, render, empty }) {
  if (!rows || rows.length === 0) return <p className="adm-empty">{empty}</p>;
  return (
    <ul className="adm-people">
      {rows.map((r, i) => {
        const p = render(r);
        return (
          <li key={p.key || i}>
            <span className="adm-avatar">{initials(p.name)}</span>
            <div className="adm-person-main">
              <strong>{p.name}</strong>
              <small>{p.sub}</small>
            </div>
            <div className="adm-person-side">{p.side}</div>
          </li>
        );
      })}
    </ul>
  );
}

function AdminLogin({ onDone }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const { error: err } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (err) setError(err.message);
    else onDone();
  };

  return (
    <div className="adm-gate">
      <form className="adm-login" onSubmit={submit}>
        <h1>SoleSyndicate<span>.</span></h1>
        <p>Admin analytics. Sign in with the admin account.</p>
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="username"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        {error && <div className="adm-error">{error}</div>}
        <button type="submit" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <small>
          Signed in with Google on the store? Open this page in the same browser
          and it will use that session.
        </small>
        <a href="/">← Back to store</a>
      </form>
    </div>
  );
}

const NAV = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid', title: 'Sales Dashboard', sub: 'Track your marketplace performance and growth in real time.' },
  { id: 'orders', label: 'Orders', icon: 'bag', title: 'Orders', sub: 'Every order, how it is paid and where it is up to.' },
  { id: 'listings', label: 'Listings', icon: 'shoe', title: 'Listings', sub: 'The shoes on the store and what is selling.' },
  { id: 'members', label: 'Members', icon: 'users', title: 'Members', sub: 'Who is joining and how they sign in.' },
  { id: 'feedback', label: 'Feedback', icon: 'star', title: 'Feedback', sub: 'What buyers and visitors are saying.' },
];

export default function AdminDashboard() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [view, setView] = useState('dashboard');
  const [chartMode, setChartMode] = useState('sales');
  const [partnerShoes, setPartnerShoes] = useState([]);

  useEffect(() => {
    fetchFreeShoeCatalog().then(setPartnerShoes).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return undefined;
    supabase.auth.getSession().then(({ data: s }) => setSession(s.session || null));
    const { data: sub } = supabase.auth.onAuthStateChange((_evt, s) => setSession(s || null));
    return () => sub.subscription.unsubscribe();
  }, []);

  const email = String(session?.user?.email || '').trim().toLowerCase();
  const isAdmin = Boolean(session) && email === ADMIN_EMAIL;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const { data: result, error: err } = await supabase.rpc('admin_analytics', {
      p_days: days,
    });
    setLoading(false);
    if (err) {
      setError(
        /admin_analytics|schema cache|does not exist|could not find/i.test(err.message)
          ? 'The analytics function is not set up yet. Run supabase/migrations/202612110001_admin_analytics.sql in the Supabase SQL Editor.'
          : err.message
      );
      return;
    }
    setData(result);
  }, [days]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  // Signing out here signs out of the whole site: it ends the Supabase login
  // (shared with the store) and clears the store's saved member session too.
  const signOut = async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore sign-out errors; we still clear the local session below
    }
    try {
      localStorage.removeItem('solesyndicate_session_v1');
    } catch {
      // Ignore storage errors
    }
    setData(null);
    window.location.assign('/');
  };

  const u = data?.users;
  const l = data?.listings;
  const o = data?.orders;
  const m = data?.messages;
  const f = data?.feedback;
  const r = data?.seller_reviews;
  const sectionErrors = Object.entries(data?.errors || {});
  const oldFunction = sectionErrors.some(([, msg]) => /does not exist/i.test(String(msg)));

  // The store's built-in shoes count too, not only the ones members listed.
  const catalog = useMemo(() => [...DEFAULT_PRODUCTS, ...partnerShoes], [partnerShoes]);
  const mergeCatalog = useCallback(
    (rows, labelOf) => {
      const totals = new Map((rows || []).map((x) => [x.label, Number(x.value) || 0]));
      catalog.forEach((p) => {
        const label = labelOf(p);
        totals.set(label, (totals.get(label) || 0) + 1);
      });
      return [...totals]
        .map(([label, value]) => ({ label, value }))
        .sort((a, b) => b.value - a.value);
    },
    [catalog]
  );
  const categories = useMemo(
    () => mergeCatalog(l?.by_category, (p) => p.category || 'Other'),
    [mergeCatalog, l]
  );
  const brands = useMemo(
    () => mergeCatalog(l?.by_brand, (p) => String(p.brand || 'Other').toUpperCase()).slice(0, 8),
    [mergeCatalog, l]
  );
  const mostSaved = (data?.wishlist || [])
    .map((w) => ({
      label: w.name || catalog.find((p) => String(p.id) === String(w.id))?.name,
      value: w.value,
    }))
    .filter((w) => w.label)
    .slice(0, 8);

  // Running total of members: everyone who joined before the period, plus each day's sign-ups.
  const allMembers = useMemo(() => {
    let running = Math.max(0, Number(u?.total || 0) - Number(u?.new_in_period || 0));
    return (u?.by_day || []).map((d) => {
      running += Number(d.value) || 0;
      return { day: d.day, value: running };
    });
  }, [u]);

  if (!isSupabaseConfigured || !supabase) {
    return (
      <div className="adm-gate">
        <div className="adm-login">
          <h1>SoleSyndicate<span>.</span></h1>
          <div className="adm-error">Supabase is not configured in this build.</div>
        </div>
      </div>
    );
  }
  if (session === undefined) return <div className="adm-gate"><p className="adm-muted">Checking access…</p></div>;
  if (!session) return <AdminLogin onDone={() => {}} />;
  if (!isAdmin) {
    return (
      <div className="adm-gate">
        <div className="adm-login">
          <h1>SoleSyndicate<span>.</span></h1>
          <div className="adm-error">
            Access denied. {session.user.email} is not the admin account.
          </div>
          <button type="button" onClick={signOut}>Sign out</button>
          <a href="/">← Back to store</a>
        </div>
      </div>
    );
  }

  const current = NAV.find((n) => n.id === view) || NAV[0];
  const salesByDay = (o?.by_day || []).map((d) => ({ day: d.day, value: Number(d.gmv) || 0 }));
  const ordersByDay = (o?.by_day || []).map((d) => ({ day: d.day, value: Number(d.value) || 0 }));
  const totalSales = sumOf(salesByDay);
  const periodLabel = `last ${days} days`;

  return (
    <div className="adm-shell">
      <aside className="adm-side">
        <div className="adm-brand">
          SoleSyndicate<span>.</span>
          <small>Admin</small>
        </div>
        <nav className="adm-nav" aria-label="Admin sections">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={view === n.id ? 'active' : ''}
              onClick={() => setView(n.id)}
            >
              <Ico name={n.icon} />
              <span>{n.label}</span>
            </button>
          ))}
        </nav>
        <div className="adm-side-foot">
          <div className="adm-account">
            <span className="adm-avatar dark">{initials(session.user.email)}</span>
            <div>
              <strong>Admin</strong>
              <small title={session.user.email}>{session.user.email}</small>
            </div>
          </div>
          <a href="/" className="adm-side-link"><Ico name="store" size={18} /> Back to store</a>
          <button type="button" className="adm-side-link" onClick={signOut}>
            <Ico name="out" size={18} /> Sign out
          </button>
        </div>
      </aside>

      <div className="adm-content">
        <header className="adm-head">
          <div>
            <h1>{current.title}</h1>
            <p>{current.sub}</p>
          </div>
          <div className="adm-head-actions">
            <div className="adm-seg" role="group" aria-label="Date range">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  className={days === d ? 'on' : ''}
                  onClick={() => setDays(d)}
                >
                  {d} days
                </button>
              ))}
            </div>
            <button type="button" className="adm-primary" onClick={load} disabled={loading}>
              <Ico name="refresh" size={17} />
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </header>

        <nav className="adm-tabs" aria-label="Admin sections">
          {NAV.map((n) => (
            <button key={n.id} type="button" className={view === n.id ? 'active' : ''} onClick={() => setView(n.id)}>
              {n.label}
            </button>
          ))}
        </nav>

        <main className="adm-main">
          {error && <div className="adm-error">{error}</div>}
          {sectionErrors.length > 0 && (
            <div className="adm-warn">
              Some numbers could not load:{' '}
              {sectionErrors.map(([k, msg]) => `${k} (${msg})`).join('; ')}.
              {oldFunction && (
                <>
                  {' '}
                  Your database still has the old analytics function. Run{' '}
                  <code>supabase/migrations/202612110001_admin_analytics.sql</code> in the Supabase
                  SQL Editor, then press Refresh.
                </>
              )}
            </div>
          )}
          {!data && !error && <p className="adm-muted">Loading…</p>}

          {data && view === 'dashboard' && (
            <>
              <div className="adm-kpis">
                <Kpi dark id="k1" label="Total sales" value={peso(totalSales)} note={periodLabel} spark={salesByDay.map((d) => d.value)} />
                <Kpi id="k2" label="Orders" value={num(o?.in_period)} note={`${num(o?.total)} all time`} spark={ordersByDay.map((d) => d.value)} />
                <Kpi id="k3" label="New members" value={num(u?.new_in_period)} note={`${num(u?.total)} members in total`} spark={(u?.by_day || []).map((d) => d.value)} />
                <Kpi
                  id="k4"
                  label="Shoes on the store"
                  value={num(catalog.length + Number(l?.total || 0))}
                  note={`${num(l?.total)} listed by members`}
                  spark={(l?.by_day || []).map((d) => d.value)}
                />
              </div>

              <div className="adm-row two-one">
                <Card
                  title="Overview"
                  action={
                    <div className="adm-toggle" role="group" aria-label="Chart type">
                      <button type="button" className={chartMode === 'sales' ? 'on' : ''} onClick={() => setChartMode('sales')}>Sales</button>
                      <button type="button" className={chartMode === 'orders' ? 'on' : ''} onClick={() => setChartMode('orders')}>Orders</button>
                    </div>
                  }
                >
                  <p className="adm-sub">
                    {chartMode === 'sales' ? 'Sales' : 'Orders'} per day, {periodLabel}
                  </p>
                  {chartMode === 'sales' ? (
                    <AreaChart id="s" data={salesByDay} format={peso} axisFormat={compactPeso} />
                  ) : (
                    <AreaChart id="o" data={ordersByDay} format={(v) => `${num(v)} orders`} axisFormat={(v) => num(Math.round(v))} />
                  )}
                </Card>
                <Card title="Shoes by category" sub="store + members">
                  <Donut data={categories} centerValue={num(sumOf(categories))} centerLabel="Shoes" />
                </Card>
              </div>

              <div className="adm-row three">
                <Card title="Top sellers" sub="by sales">
                  <Table
                    empty="No sales yet."
                    rows={o?.top_sellers}
                    columns={[
                      { label: 'Seller', render: (x) => x.label },
                      { label: 'Orders', right: true, render: (x) => num(x.orders) },
                      { label: 'Sales', right: true, render: (x) => peso(x.gmv) },
                    ]}
                  />
                </Card>
                <Card title="Recent orders">
                  <PersonList
                    empty="No orders yet."
                    rows={(o?.recent || []).slice(0, 5)}
                    render={(x) => ({
                      key: x.order_number,
                      name: x.item || x.order_number,
                      sub: `#${x.order_number}`,
                      side: (
                        <>
                          <b>{peso(x.grand_total)}</b>
                          <StatusChip status={x.status} />
                        </>
                      ),
                    })}
                  />
                </Card>
                <Card title="Newest members">
                  <PersonList
                    empty="No members yet."
                    rows={(u?.recent || []).slice(0, 5)}
                    render={(x) => ({
                      key: x.email,
                      name: x.name,
                      sub: x.email,
                      side: <small>{when(x.created_at)}</small>,
                    })}
                  />
                </Card>
              </div>
            </>
          )}

          {data && view === 'orders' && (
            <div className="adm-row two">
              {hasValues(ordersByDay) && (
                <Card title="Orders per day" sub={periodLabel}>
                  <BarChart data={ordersByDay} color="#111827" />
                </Card>
              )}
              {(o?.by_day || []).some((d) => Number(d.gmv) > 0) && (
                <Card title="Sales per day" sub={periodLabel}>
                  <AreaChart id="s2" data={salesByDay} format={peso} axisFormat={compactPeso} />
                </Card>
              )}
              {hasValues(o?.by_status) && (
                <Card title="Orders by status">
                  <Donut data={o.by_status} pretty centerValue={num(o.total)} centerLabel="Orders" />
                </Card>
              )}
              {hasValues(o?.by_payment) && (
                <Card title="Payment method">
                  <HBars data={o.by_payment} pretty />
                </Card>
              )}
              {hasValues(o?.by_shipping) && (
                <Card title="Shipping option">
                  <HBars data={o.by_shipping} pretty />
                </Card>
              )}
              <Card title="Recent orders" className="full">
                <Table
                  empty="No orders yet."
                  rows={o?.recent}
                  columns={[
                    { label: 'Order', render: (x) => `#${x.order_number}` },
                    { label: 'Item', key: 'item' },
                    { label: 'Payment', render: (x) => pretty(x.payment_method) },
                    { label: 'Status', render: (x) => <StatusChip status={x.status} /> },
                    { label: 'Placed', render: (x) => when(x.created_at) },
                    { label: 'Total', right: true, render: (x) => peso(x.grand_total) },
                  ]}
                />
              </Card>
            </div>
          )}

          {data && view === 'listings' && (
            <div className="adm-row two">
              <div className="adm-kpis full">
                <Kpi id="l1" dark label="Shoes on the store" value={num(catalog.length + Number(l?.total || 0))} note={`${num(l?.total)} from members`} spark={(l?.by_day || []).map((d) => d.value)} />
                <Kpi id="l2" label="In stock (members)" value={num(l?.in_stock)} note={`${num(l?.out_of_stock)} sold out`} />
                <Kpi id="l3" label="Pairs for sale" value={num(l?.units)} note="member listings" />
                <Kpi id="l4" label="Stock value" value={peso(l?.inventory_value)} note="member listings" />
              </div>
              {hasValues(l?.by_day) && (
                <Card title="New listings per day" sub={periodLabel}>
                  <BarChart data={l.by_day} />
                </Card>
              )}
              <Card title="Shoes by brand">
                <HBars data={brands} />
              </Card>
              {hasValues(l?.by_gender) && (
                <Card title="Shoes by gender" sub="member listings">
                  <Donut data={l.by_gender} centerLabel="Listings" />
                </Card>
              )}
              {hasValues(mostSaved) && (
                <Card title="Most saved shoes" sub="hearts">
                  <HBars data={mostSaved} />
                </Card>
              )}
              {hasValues(l?.top_sellers) && (
                <Card title="Sellers with most listings">
                  <HBars data={l.top_sellers} />
                </Card>
              )}
              {hasRows(l?.low_stock) && (
                <Card title="Low stock" sub="2 or fewer">
                  <Table
                    rows={l.low_stock}
                    columns={[
                      { label: 'Shoe', key: 'name' },
                      { label: 'Seller', key: 'seller_name' },
                      { label: 'Left', right: true, render: (x) => num(x.stock) },
                    ]}
                  />
                </Card>
              )}
            </div>
          )}

          {data && view === 'members' && (
            <div className="adm-row two">
              <div className="adm-kpis full">
                <Kpi id="m1" dark label="Members" value={num(u?.total)} note={`+${num(u?.new_in_period)} in ${periodLabel}`} spark={allMembers.map((d) => d.value)} />
                <Kpi id="m2" label="Messages sent" value={num(sumOf(m?.by_day))} note={periodLabel} spark={(m?.by_day || []).map((d) => d.value)} />
              </div>
              {hasValues(allMembers) && (
                <Card title="All members" sub={`${num(u?.total)} total`}>
                  <AreaChart id="m" data={allMembers} format={(v) => `${num(v)} members`} axisFormat={(v) => num(Math.round(v))} />
                </Card>
              )}
              {hasValues(u?.by_day) && (
                <Card title="New members per day" sub={periodLabel}>
                  <BarChart data={u.by_day} color="#111827" />
                </Card>
              )}
              {hasValues(u?.by_provider) && (
                <Card title="Sign-in method">
                  <Donut data={u.by_provider} pretty centerValue={num(u.total)} centerLabel="Members" />
                </Card>
              )}
              {hasValues(m?.by_day) && (
                <Card title="Messages per day" sub={periodLabel}>
                  <BarChart data={m.by_day} />
                </Card>
              )}
              <Card title="Newest members" className="full">
                <Table
                  empty="No members yet."
                  rows={u?.recent}
                  columns={[
                    { label: 'Name', key: 'name' },
                    { label: 'Email', key: 'email' },
                    { label: 'Sign-in', render: (x) => pretty(x.provider) },
                    { label: 'Joined', render: (x) => when(x.created_at) },
                  ]}
                />
              </Card>
            </div>
          )}

          {data && view === 'feedback' && (
            <div className="adm-row two">
              <Card title="Website rating" sub={`${num(f?.total)} reviews`}>
                <div className="adm-rating">
                  <strong>{f?.avg_rating ?? '–'}</strong>
                  <span>out of 5</span>
                </div>
                {hasValues(f?.by_rating) ? (
                  <HBars data={(f?.by_rating || []).map((d) => ({ ...d, label: `${d.label} ★` }))} />
                ) : (
                  <p className="adm-empty">No ratings yet.</p>
                )}
              </Card>
              <Card title="Seller reviews" sub={`${num(r?.total)} reviews · ${r?.avg_rating ?? '–'} ★ avg`}>
                <Table
                  empty="No seller reviews yet."
                  rows={r?.recent}
                  columns={[
                    { label: 'Seller', key: 'seller_name' },
                    { label: 'From', key: 'reviewer_name' },
                    { label: 'Rating', render: (x) => '★'.repeat(Number(x.rating) || 0) },
                    { label: 'Comment', key: 'comment' },
                  ]}
                />
              </Card>
              <Card title="Latest website feedback" className="full">
                <Table
                  empty="No feedback yet."
                  rows={f?.recent}
                  columns={[
                    { label: 'From', key: 'author_name' },
                    { label: 'Rating', render: (x) => '★'.repeat(Number(x.rating) || 0) },
                    { label: 'Message', key: 'message' },
                    { label: 'Sent', render: (x) => when(x.created_at) },
                  ]}
                />
              </Card>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}