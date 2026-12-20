'use strict';
// Read-only catalogue/identity verification. No playback, watch state or token files.
const fs = require('node:fs');
const path = require('node:path');
const { Lampa, storage, createSource } = require('./smoke-test.js');
const host = 'https://api.service-kp.com';
const token = process.env.KP_ACCESS_TOKEN;
if (!token) {
  console.error('KP_ACCESS_TOKEN is required in the environment. No credentials are read from browser profiles or logs.');
  process.exit(2);
}
storage.kp_token = token;
let seed = Number(process.env.KP_FUZZ_SEED || 20261219) >>> 0;
const initialSeed = seed;
function random(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * n); }
async function get(url, signal) {
  const parsed = new URL(url);
  if (parsed.origin !== host || !parsed.pathname.startsWith('/v1/items')) throw Error('Unexpected API destination');
  const response = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, signal: signal || AbortSignal.timeout(15000), redirect: 'error' });
  if (!response.ok) { const error = Error('API HTTP ' + response.status); error.status = response.status; throw error; }
  return response.json();
}
async function resolve(movie) {
  const candidates = new Map();
  let complete, requests = 0;
  const result = new Promise(done => { complete = done; });
  Lampa.Reguest = function () {
    const controllers = new Set();
    this.timeout = () => {};
    this.clear = () => { for (const c of controllers) c.abort(); controllers.clear(); };
    this.silent = (url, ok, err, body) => {
      const parsed = new URL(url);
      if (parsed.origin === host && /^\/v1\/items\/\d+$/.test(parsed.pathname)) {
        complete({ opened: Number(parsed.pathname.split('/').pop()) }); return;
      }
      if (body || parsed.origin !== host || parsed.pathname !== '/v1/items/search') {
        complete({ error: 'Unexpected operation; refused' }); return;
      }
      requests++;
      const controller = new AbortController(); controllers.add(controller);
      const timeout = setTimeout(() => controller.abort(), 15000);
      get(url, controller.signal).then(json => {
        controllers.delete(controller); clearTimeout(timeout);
        for (const item of json.items || []) candidates.set(Number(item.id), { id: item.id, title: item.title, year: item.year, imdb: item.imdb, type: item.type });
        ok(json);
      }).catch(error => {
        controllers.delete(controller); clearTimeout(timeout);
        if (error.status === 401 || error.status === 403) { complete({ error: 'API HTTP ' + error.status }); return; }
        err({ status: error.status || 0 }, 'error');
      });
    };
  };
  const component = { loading() {}, similars: items => complete({ choices: Array.from(items, x => Number(x.id)) }), doesNotAnswer: () => complete({ missing: true }) };
  const source = new createSource(component, { movie });
  const timer = setTimeout(() => { source.destroy(); complete({ error: 'Search exceeded 90 seconds' }); }, 90000);
  try {
    source.searchByTitle({ movie }, movie.name || movie.title);
    const verdict = await result;
    return { ...verdict, requests, candidates };
  } finally { clearTimeout(timer); source.destroy(); }
}
(async () => {
  const cases = ['frieren', 'brat'].map(name => ({ label: name, movie: JSON.parse(fs.readFileSync(path.join(__dirname, 'security/fixtures/search', name + '-tmdb.json'))) }));
  // Real API catalogue round trips; these are separate from cross-provider fixtures.
  const count = Number(process.env.KP_LIVE_SAMPLE_SIZE || 12);
  if (!Number.isInteger(count) || count < 0 || count > 40) throw Error('KP_LIVE_SAMPLE_SIZE must be 0..40');
  if (count) {
    const catalogue = await get(host + '/v1/items?type=serial&perpage=50&page=' + (1 + random(10)));
    const items = (catalogue.items || []).slice();
    while (items.length && cases.length < count + 2) {
      const item = items.splice(random(items.length), 1)[0];
      const titles = String(item.title || '').split(' / ');
      cases.push({ label: 'catalogue', expected: Number(item.id), movie: { name: titles[0], original_name: titles[1] || '', first_air_date: String(item.year) + '-01-01', imdb_id: item.imdb ? 'tt' + String(item.imdb).replace(/^tt/, '') : '' } });
    }
  }
  if (cases.length !== count + 2) throw Error('Not enough catalogue entries for the requested live sample');
  const reports = [];
  for (const entry of cases) {
    const r = await resolve(entry.movie);
    const expectedImdb = String(entry.movie.imdb_id || entry.movie.external_ids?.imdb_id || '').replace(/^tt0*/, '');
    const isTarget = id => entry.expected === id || (expectedImdb && String(r.candidates.get(id)?.imdb || '').replace(/^tt0*/, '') === expectedImdb);
    const ids = r.opened ? [r.opened] : r.choices || [];
    const found = ids.filter(isTarget);
    const status = r.error ? 'error' : r.opened && !found.length ? 'wrong-item' : found.length ? (r.opened ? 'selected' : 'offered') : 'missing';
    reports.push({ label: entry.label, title: entry.movie.name || entry.movie.title, status, requests: r.requests, error: r.error,
      results: ids.map(id => r.candidates.get(id) || { id }) });
    if (r.error) break;
  }
  console.log(JSON.stringify({ seed: initialSeed, scope: 'identity resolution only; no media playback', reports }, null, 2));
  if (reports.length !== cases.length || reports.some(r => !['selected', 'offered'].includes(r.status))) process.exitCode = 1;
})().catch(error => { console.error(error.status ? 'API HTTP ' + error.status : error.name + ': live check failed'); process.exitCode = 1; });
