import { useCallback, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../../middleware/supabaseClient';
import './admin.css';

// Only this account sees the dashboard. The real lock is in the database
// (supabase/migrations/202612110001_admin_analytics.sql): even if someone edits
// this file in their browser, the database refuses to send them any numbers.
const ADMIN_EMAIL = 'solesyndicateadmin@gmail.com';

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString('en-PH', { maximumFractionDigits: 0 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-PH');
const shortDay = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
};
const when = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';
const pretty = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());

/* ---------- small charts (no chart library needed) ---------- */

function BarChart({ data, color = '#facc15', format = num }) {
  if (!data || data.length === 0) return <p className="adm-empty">No data yet.</p>;
  const W = 640;
  const H = 190;
  const padL = 8;
  const padB = 24;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  const bw = (W - padL * 2) / data.length;
  const every = Math.max(1, Math.ceil(data.length / 8));
  return (
    <svg className="adm-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      {data.map((d, i) => {
        const v = Number(d.value) || 0;
        const h = ((H - padB - 14) * v) / max;
        const x = padL + i * bw + bw * 0.12;
        return (
          <g key={d.day || d.label || i}>
            <rect
              x={x}
              y={H - padB - h}
              width={Math.max(2, bw * 0.76)}
              height={Math.max(v > 0 ? 2 : 0, h)}
              rx="3"
              fill={color}
            >
              <title>{`${d.day ? shortDay(d.day) : d.label}: ${format(v)}`}</title>
            </rect>
            {i % every === 0 && (
              <text x={x + bw * 0.38} y={H - 8} textAnchor="middle" className="adm-axis">
                {d.day ? shortDay(d.day) : d.label}
              </text>
            )}
          </g>
        );
      })}
      <line x1="0" x2={W} y1={H - padB} y2={H - padB} className="adm-baseline" />
    </svg>
  );
}

function LineChart({ data, color = '#111111', format = peso }) {
  if (!data || data.length === 0) return <p className="adm-empty">No data yet.</p>;
  const W = 640;
  const H = 190;
  const padB = 24;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  const step = data.length > 1 ? (W - 16) / (data.length - 1) : 0;
  const pts = data.map((d, i) => [
    8 + i * step,
    H - padB - ((H - padB - 14) * (Number(d.value) || 0)) / max,
  ]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${H - padB} L${pts[0][0].toFixed(1)},${H - padB} Z`;
  const every = Math.max(1, Math.ceil(data.length / 8));
  return (
    <svg className="adm-chart" viewBox={`0 0 ${W} ${H}`} role="img">
      <path d={area} fill={color} opacity="0.08" />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <g key={data[i].day || i}>
          <circle cx={p[0]} cy={p[1]} r="3.5" fill="#facc15" stroke={color} strokeWidth="1.5">
            <title>{`${shortDay(data[i].day)}: ${format(data[i].value)}`}</title>
          </circle>
          {i % every === 0 && (
            <text x={p[0]} y={H - 8} textAnchor="middle" className="adm-axis">
              {shortDay(data[i].day)}
            </text>
          )}
        </g>
      ))}
      <line x1="0" x2={W} y1={H - padB} y2={H - padB} className="adm-baseline" />
    </svg>
  );
}

function HBars({ data, format = num, pretty: prettify = false }) {
  if (!data || data.length === 0) return <p className="adm-empty">No data yet.</p>;
  const max = Math.max(1, ...data.map((d) => Number(d.value) || 0));
  return (
    <ul className="adm-hbars">
      {data.map((d) => (
        <li key={d.label}>
          <span className="adm-hbar-label" title={d.label}>
            {prettify ? pretty(d.label) : d.label}
          </span>
          <span className="adm-hbar-track">
            <span
              className="adm-hbar-fill"
              style={{ width: `${Math.max(3, ((Number(d.value) || 0) / max) * 100)}%` }}
            />
          </span>
          <span className="adm-hbar-value">{format(d.value)}</span>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, sub, children, wide }) {
  return (
    <section className={`adm-card ${wide ? 'wide' : ''}`}>
      <header>
        <h3>{title}</h3>
        {sub && <span>{sub}</span>}
      </header>
      {children}
    </section>
  );
}

function Kpi({ label, value, note }) {
  return (
    <div className="adm-kpi">
      <span className="adm-kpi-label">{label}</span>
      <strong>{value}</strong>
      {note && <span className="adm-kpi-note">{note}</span>}
    </div>
  );
}

function Table({ columns, rows, empty = 'Nothing yet.' }) {
  if (!rows || rows.length === 0) return <p className="adm-empty">{empty}</p>;
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={{ textAlign: c.align || 'left' }}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.key} style={{ textAlign: c.align || 'left' }}>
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

/* ---------- sign-in + access gate ---------- */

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

export default function AdminDashboard() {
  const [session, setSession] = useState(undefined); // undefined = still checking
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  const u = data?.users;
  const l = data?.listings;
  const o = data?.orders;
  const m = data?.messages;
  const f = data?.feedback;
  const r = data?.seller_reviews;
  const sectionErrors = Object.entries(data?.errors || {});

  // Running total of members: start from everyone who joined before the
  // selected period, then add each day's new sign-ups on top.
  let runningTotal = Math.max(0, Number(u?.total || 0) - Number(u?.new_in_period || 0));
  const allMembers = (u?.by_day || []).map((d) => {
    runningTotal += Number(d.value) || 0;
    return { day: d.day, value: runningTotal };
  });

  return (
    <div className="adm-root">
      <header className="adm-top">
        <div>
          <h1>SoleSyndicate<span>.</span> <em>Admin analytics</em></h1>
          <p>
            {data?.generated_at ? `Updated ${when(data.generated_at)}` : 'Loading…'} · signed in as{' '}
            {session.user.email}
          </p>
        </div>
        <div className="adm-actions">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Date range">
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={180}>Last 180 days</option>
          </select>
          <button type="button" onClick={load} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <a href="/" className="adm-ghost">Store</a>
          <button type="button" className="adm-ghost" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <main className="adm-main">
        {error && <div className="adm-error">{error}</div>}
        {sectionErrors.length > 0 && (
          <div className="adm-warn">
            Some sections could not load:{' '}
            {sectionErrors.map(([k, v]) => `${k} (${v})`).join('; ')}
          </div>
        )}

        {!data && !error && <p className="adm-muted">Loading numbers…</p>}

        {data && (
          <>
            <div className="adm-kpis">
              <Kpi label="Members" value={num(u?.total)} note={`+${num(u?.new_in_period)} in ${days} days`} />
              <Kpi label="Listings" value={num(l?.total)} note={`${num(l?.in_stock)} in stock · ${num(l?.out_of_stock)} sold out`} />
              <Kpi label="Orders" value={num(o?.total)} note={`${num(o?.in_period)} in ${days} days`} />
              <Kpi label="Site rating" value={f?.total ? `${f.avg_rating} ★` : '—'} note={`${num(f?.total)} feedback`} />
              <Kpi label="Inventory value" value={peso(l?.inventory_value)} note={`${num(l?.units)} pairs`} />
            </div>

            <div className="adm-grid">
              <Card title="Sales per day" sub={`last ${days} days`} wide>
                <LineChart data={(o?.by_day || []).map((d) => ({ day: d.day, value: d.gmv }))} />
              </Card>
              <Card title="Orders per day" sub={`last ${days} days`}>
                <BarChart data={o?.by_day} />
              </Card>
              <Card title="All members" sub={`${num(u?.total)} total`}>
                <LineChart data={allMembers} format={num} />
              </Card>
              <Card title="New listings per day" sub={`last ${days} days`}>
                <BarChart data={l?.by_day} />
              </Card>
              <Card title="Messages per day" sub={`last ${days} days`}>
                <BarChart data={m?.by_day} color="#111111" />
              </Card>

              <Card title="Orders by status"><HBars data={o?.by_status} pretty /></Card>
              <Card title="Listings by brand"><HBars data={l?.by_brand} /></Card>
              <Card title="Listings by category"><HBars data={l?.by_category} /></Card>
              <Card title="Sign-in method"><HBars data={u?.by_provider} pretty /></Card>
              <Card title="Feedback ratings" sub={r ? `${num(r.total)} seller reviews · ${r.avg_rating} ★ avg` : undefined}>
                <HBars data={f?.by_rating} format={(v) => num(v)} />
              </Card>

              <Card title="Top sellers by sales">
                <Table
                  columns={[
                    { key: 'label', label: 'Seller' },
                    { key: 'orders', label: 'Orders', align: 'right', render: (x) => num(x.orders) },
                    { key: 'gmv', label: 'Sales', align: 'right', render: (x) => peso(x.gmv) },
                  ]}
                  rows={o?.top_sellers}
                />
              </Card>
              <Card title="Sellers with most listings"><HBars data={l?.top_sellers} /></Card>

              <Card title="Recent orders" wide>
                <Table
                  columns={[
                    { key: 'order_number', label: 'Order' },
                    { key: 'item', label: 'Item' },
                    { key: 'status', label: 'Status', render: (x) => <span className="adm-pill">{pretty(x.status)}</span> },
                    { key: 'payment_method', label: 'Payment', render: (x) => pretty(x.payment_method) },
                    { key: 'created_at', label: 'Placed', render: (x) => when(x.created_at) },
                    { key: 'grand_total', label: 'Total', align: 'right', render: (x) => peso(x.grand_total) },
                  ]}
                  rows={o?.recent}
                  empty="No orders yet."
                />
              </Card>
              <Card title="Newest members">
                <Table
                  columns={[
                    { key: 'name', label: 'Name' },
                    { key: 'email', label: 'Email' },
                    { key: 'created_at', label: 'Joined', render: (x) => when(x.created_at) },
                  ]}
                  rows={u?.recent}
                />
              </Card>
              <Card title="Low stock (2 or fewer)">
                <Table
                  columns={[
                    { key: 'name', label: 'Shoe' },
                    { key: 'seller_name', label: 'Seller' },
                    { key: 'stock', label: 'Left', align: 'right' },
                  ]}
                  rows={l?.low_stock}
                  empty="Nothing running low."
                />
              </Card>
              <Card title="Latest website feedback" wide>
                <Table
                  columns={[
                    { key: 'author_name', label: 'From' },
                    { key: 'rating', label: 'Rating', render: (x) => '★'.repeat(x.rating) },
                    { key: 'message', label: 'Message' },
                    { key: 'created_at', label: 'Sent', render: (x) => when(x.created_at) },
                  ]}
                  rows={f?.recent}
                  empty="No feedback yet."
                />
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}