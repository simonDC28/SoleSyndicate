// SoleSyndicate – Performance and Stress Test (Grafana k6)
// Workflow under test: "Load the marketplace catalog"
//   Client (React/Vite) -> Supabase API gateway (Kong) -> PostgREST -> RLS -> PostgreSQL public.listings
//
// The default request is the SAME query the app sends in
// frontend/src/services/supabaseClient.js -> fetchListingsFromSupabase():
//   supabase.from('listings').select('*').order('created_at', { ascending: false })
//
// Environment variables
//   SUPABASE_URL       https://<project>.supabase.co          (required)
//   SUPABASE_ANON_KEY  publishable / anon key                  (required, never logged)
//   VUS                1..20                                   (default 1)
//   DURATION           e.g. 60s                                (default 60s)
//   THINK_TIME         seconds between requests per VU         (default 1)
//   QUERY              app      -> select=*&order=created_at.desc         (default, matches the app)
//                      limited  -> explicit columns + limit=50           (query used in Run 1)

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Counter } from 'k6/metrics';

const workflowDuration = new Trend('listings_workflow_duration', true);
const rowsReturned = new Trend('listings_rows_returned');
const businessFailures = new Counter('business_check_failures');

const SUPABASE_URL = (__ENV.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_ANON_KEY = __ENV.SUPABASE_ANON_KEY || '';
const VUS = Number(__ENV.VUS || 1);
const DURATION = __ENV.DURATION || '60s';
const THINK_TIME = Number(__ENV.THINK_TIME || 1);
const QUERY = (__ENV.QUERY || 'app').toLowerCase();

// ---- Guardrails (same intent as the course starter script) ----
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL)) {
  throw new Error('SUPABASE_URL must be your own project URL, e.g. https://abcd.supabase.co');
}
if (!SUPABASE_ANON_KEY) {
  throw new Error('Set SUPABASE_ANON_KEY (the anon/publishable key from frontend/.env).');
}
if (!Number.isInteger(VUS) || VUS < 1 || VUS > 20) {
  throw new Error('VUS must be between 1 and 20 (approved maximum workload).');
}
if (!['app', 'limited'].includes(QUERY)) {
  throw new Error('QUERY must be "app" or "limited".');
}

const QUERY_STRING = {
  app: 'select=*&order=created_at.desc',
  limited:
    'select=id,brand,name,subtitle,price,stock,option_stocks,created_at&order=created_at.desc&limit=50',
}[QUERY];

export const options = {
  vus: VUS,
  duration: DURATION,
  maxRedirects: 0,
  thresholds: {
    // Acceptance criteria from test-plan.md (Task 4.1)
    http_req_duration: ['avg<1000', 'p(95)<2000'],
    http_req_failed: [
      'rate<0.01',
      // Stopping condition: abort the run if more than 10% of requests fail
      { threshold: 'rate<0.10', abortOnFail: true, delayAbortEval: '15s' },
    ],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const response = http.get(`${SUPABASE_URL}/rest/v1/listings?${QUERY_STRING}`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      Accept: 'application/json',
    },
    timeout: '5s',
    tags: { workflow: 'catalog', query: QUERY },
  });

  workflowDuration.add(response.timings.duration);

  let rows = null;
  try {
    rows = response.json();
  } catch (_) {
    rows = null;
  }
  if (Array.isArray(rows)) rowsReturned.add(rows.length);

  const passed = check(response, {
    'HTTP status is 200': (r) => r.status === 200,
    'Response is a JSON array': () => Array.isArray(rows),
    // Business checks: what the storefront needs to render a product card
    'Every listing has id, brand and name': () =>
      Array.isArray(rows) && rows.every((x) => x.id != null && x.brand && x.name),
    'Every price is a valid non-negative number': () =>
      Array.isArray(rows) && rows.every((x) => Number.isFinite(Number(x.price)) && Number(x.price) >= 0),
    'Listings are newest first': () =>
      Array.isArray(rows) &&
      rows.every((x, i) => i === 0 || !x.created_at || !rows[i - 1].created_at ||
        Date.parse(rows[i - 1].created_at) >= Date.parse(x.created_at)),
  });
  if (!passed) businessFailures.add(1);

  sleep(THINK_TIME);
}
