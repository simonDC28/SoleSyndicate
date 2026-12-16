// Address lists for the sign-up form, in one file.
//
// 1) Philippines: Region > Province > City/Municipality > Barangay
//    Source: the free, official PSGC API  https://psgc.gitlab.io/api
// 2) Every other country: Country > State/Province > City
//    Source: the free CountriesNow API    https://countriesnow.space

// ---------------------------------------------------------------------------
// Philippines (PSGC)
// ---------------------------------------------------------------------------
const PSGC_BASE = 'https://psgc.gitlab.io/api';
const psgcCache = new Map();

// Metro Manila (NCR) has no provinces, so we show it as one "province".
export const NCR_PROVINCE_CODE = '__ncr__';
export const NCR_PROVINCE_NAME = 'Metro Manila';

async function getPsgcList(path) {
  if (psgcCache.has(path)) return psgcCache.get(path);

  const res = await fetch(`${PSGC_BASE}${path}`);
  if (!res.ok) throw new Error(`PSGC request failed (${res.status})`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : [];
  psgcCache.set(path, list);
  return list;
}

const byName = (a, b) => a.name.localeCompare(b.name, 'en');

export async function fetchRegions() {
  const list = await getPsgcList('/regions/');
  return list
    .map((r) => ({
      code: r.code,
      name: r.name,
      label:
        r.regionName && r.regionName !== r.name
          ? `${r.regionName} (${r.name})`
          : r.name
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

export async function fetchProvinces(regionCode) {
  const list = await getPsgcList(`/regions/${regionCode}/provinces/`);
  return list.map((p) => ({ code: p.code, name: p.name })).sort(byName);
}

export async function fetchRegionCities(regionCode) {
  const list = await getPsgcList(
    `/regions/${regionCode}/cities-municipalities/`
  );
  return list.map((c) => ({ code: c.code, name: c.name })).sort(byName);
}

export async function fetchProvinceCities(provinceCode) {
  const list = await getPsgcList(
    `/provinces/${provinceCode}/cities-municipalities/`
  );
  return list.map((c) => ({ code: c.code, name: c.name })).sort(byName);
}

export async function fetchBarangays(cityCode) {
  const list = await getPsgcList(
    `/cities-municipalities/${cityCode}/barangays/`
  );
  return list.map((b) => ({ code: b.code, name: b.name })).sort(byName);
}

// ---------------------------------------------------------------------------
// Rest of the world (CountriesNow)
// ---------------------------------------------------------------------------
const WORLD_BASE = 'https://countriesnow.space/api/v0.1';
const worldCache = new Map();

async function worldRequest(path, body) {
  const key = `${path}|${body ? JSON.stringify(body) : ''}`;
  if (worldCache.has(key)) return worldCache.get(key);

  const res = await fetch(
    `${WORLD_BASE}${path}`,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        }
      : undefined
  );

  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  // The API answers { error: true } when a country/state has no data.
  if (!json || json.error) {
    if (res.status >= 500) {
      throw new Error(`Address service error (${res.status})`);
    }
    worldCache.set(key, null);
    return null;
  }
  worldCache.set(key, json);
  return json;
}

const sortText = (list) => [...list].sort((a, b) => a.localeCompare(b, 'en'));

export async function fetchCountries() {
  const json = await worldRequest('/countries/iso');
  const list = Array.isArray(json?.data) ? json.data : [];
  if (list.length === 0) throw new Error('No countries returned');
  return list
    .map((c) => ({ name: c.name, iso2: c.Iso2 }))
    .filter((c) => c.name)
    .sort(byName);
}

export async function fetchStates(country) {
  const json = await worldRequest('/countries/states', { country });
  const states = json?.data?.states;
  if (!Array.isArray(states)) return [];
  return sortText(states.map((s) => s.name).filter(Boolean));
}

export async function fetchStateCities(country, state) {
  const json = await worldRequest('/countries/state/cities', {
    country,
    state
  });
  return Array.isArray(json?.data) ? sortText(json.data) : [];
}

export async function fetchCountryCities(country) {
  const json = await worldRequest('/countries/cities', { country });
  return Array.isArray(json?.data) ? sortText(json.data) : [];
}