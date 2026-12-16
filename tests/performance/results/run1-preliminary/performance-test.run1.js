import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';

const listingsDuration = new Trend('listings_workflow_duration');

const supabaseUrl = (__ENV.SUPABASE_URL || '').replace(/\/$/, '');
const supabaseAnonKey = __ENV.SUPABASE_ANON_KEY || '';
const duration = __ENV.DURATION || '60s';
const vus = Number(__ENV.VUS || 1);
const thinkTime = Number(__ENV.THINK_TIME || 1);

if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(supabaseUrl)) {
  throw new Error('Set SUPABASE_URL to the project URL, for example https://project.supabase.co');
}
if (!supabaseAnonKey) {
  throw new Error('Set SUPABASE_ANON_KEY to the Supabase anon/publishable key.');
}
if (!Number.isInteger(vus) || vus < 1 || vus > 20) {
  throw new Error('VUS must be between 1 and 20.');
}

export const options = {
  vus,
  duration,
  maxRedirects: 0,
  thresholds: {
    http_req_duration: ['p(95)<2000'],
    http_req_failed: ['rate<0.01'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const url =
    `${supabaseUrl}/rest/v1/listings` +
    '?select=id,brand,name,subtitle,price,stock,option_stocks,created_at&order=created_at.desc&limit=50';

  const response = http.get(url, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
      Accept: 'application/json',
    },
    timeout: '5s',
  });

  listingsDuration.add(response.timings.duration);

  check(response, {
    'HTTP status is 200': (r) => r.status === 200,
    'Response is a JSON array': (r) => {
      try {
        return Array.isArray(r.json());
      } catch (_) {
        return false;
      }
    },
    'Listing response has the expected fields': (r) => {
      try {
        const rows = r.json();
        return rows.length === 0 ||
          ('id' in rows[0] &&
            'brand' in rows[0] &&
            'name' in rows[0]);
      } catch (_) {
        return false;
      }
    },
  });

  sleep(thinkTime);
}
