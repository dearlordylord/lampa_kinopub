// Isolated DOM regression; no browser, account or outbound requests.
// npm install --prefix /tmp/lampa-domtest --ignore-scripts jsdom@26.1.0
// NODE_PATH=/tmp/lampa-domtest/node_modules node security/card-button.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const fixture = fs.readFileSync(path.join(__dirname, 'fixtures/full-card.html'), 'utf8');
const dom = new JSDOM('<!doctype html><body><main>' + fixture + '</main></body>', { url: 'https://test.invalid/lampa/', runScripts: 'outside-only' });
const w = dom.window;
w.eval(fs.readFileSync(path.join(__dirname, '../../lampa-security-review/vender/jquery/jquery.js'), 'utf8'));
let full, Component, currentFilter;
const sourceCalls = [];
const noopSource = { searchByTitle() {}, extendChoice() {}, filter(...args) { sourceCalls.push(args); } };
const storage = {};
const noop = () => {};
w.Lampa = {
  Manifest: { app_digital: 338 },
  Storage: { get: (k, d) => k in storage ? storage[k] : d, set: (k, v) => { storage[k] = v; }, cache: (k, t, d) => d },
  Utils: { uid: () => 'test', hash: String },
  Platform: { is: () => false },
  Player: { listener: { follow: noop } },
  PlayerVideo: { listener: { follow: noop } },
  Lang: { add: noop, translate: x => x },
  Template: { add: noop, get: () => '' }, Component: { add: (name, cls) => { if (name === 'online_kp') Component = cls; } },
  Reguest: function () { this.clear = noop; this.timeout = noop; this.silent = noop; },
  Arrays: { extend: (target, source) => Object.assign(target, source) },
  Scroll: function () { this.render = () => w.$('<div>'); this.body = this.render; this.minus = noop; },
  Explorer: function () { this.appendFiles = noop; this.appendHead = noop; this.render = () => w.$('<div>'); },
  Filter: function () { currentFilter = this; this.items = []; this.set = (name, items) => { this.items = items; }; this.render = () => w.$('<div>'); this.chosen = noop; },
  Listener: { follow: (name, cb) => { if (name === 'full') full = cb; } },
  SettingsApi: { addComponent: noop, addParam: noop }
};
w.eval(fs.readFileSync(process.env.KP_TEST_PLUGIN || path.join(__dirname, '../docs/kp.js'), 'utf8'));
assert.equal(typeof full, 'function');
const event = { type: 'complite', data: { movie: { id: 30984, name: 'Bleach' } }, body: w.$('main'), link: { activity: { render: () => w.$('main') } }, object: { id: 30984, method: 'tv' } };
full(event);
let button = [...w.document.querySelectorAll('.full-start__button')].find(x => x.textContent.trim() === 'KinoPub');
assert.ok(button, 'KinoPub source button exists');
for (let node = button; node && node.nodeType === 1; node = node.parentElement) {
  assert.notEqual(w.getComputedStyle(node).display, 'none', 'KinoPub must not be inserted into the hidden source group');
}
full(event);
assert.equal([...w.document.querySelectorAll('.full-start__button')].filter(x => x.textContent.trim() === 'KinoPub').length, 1, 'repeated full event must not duplicate the button');
const instance = new Component({ movie: { id: 30984, name: 'Bleach' } });
instance.activity = { loader: noop, toggle: noop };
instance.createSource = () => noopSource;
instance.initialize();
instance.filter({ season: ['Season 1'], voice: ['RUS · DUB · Mega-Anime', 'JPN · Orig'], voice_keys: ['ru', 'jp'] }, { season: 0, voice: 0 });
const japanese = currentFilter.items.find(item => item.voice_pick && item.title.includes('JPN'));
assert.ok(japanese, 'Japanese track must be reachable in the pre-play filter UI');
currentFilter.onSelect('filter', japanese);
assert.equal(sourceCalls.length, 1);
assert.equal(sourceCalls[0][1].stype, 'voice');
assert.equal(sourceCalls[0][2].index, 1);
console.log('KinoPub has one visible primary card button, and Japanese audio can be selected before playback.');
// Actual full-card event -> mounted source button -> unchanged English movie -> real resolver.
const englishMovie = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/search/apothecary-en-tmdb.json'), 'utf8'));
const { Lampa: sourceLampa, createSource } = require('../smoke-test.js');
const selectedItems = [];
const kpItem = { id: 95137, title: 'Монолог фармацевта / Kusuriya no Hitorigoto', year: 2023, type: 'serial', imdb: 26743760 };
sourceLampa.Reguest = function () {
  this.clear = this.timeout = () => {};
  this.silent = (url, ok) => {
    const u = new URL(url);
    if (u.pathname === '/v1/items/search') {
      const q = u.searchParams.get('q');
      ok({ items: q === 'Монолог фармацевта' || q === 'Kusuriya no Hitorigoto' ? [kpItem] : [] });
    } else if (/\/v1\/items\/\d+$/.test(u.pathname)) selectedItems.push(Number(u.pathname.split('/').pop()));
  };
};
let passedMovie;
w.Lampa.Activity = { push(activity) {
  passedMovie = activity.movie;
  new createSource({ loading() {}, similars() {}, doesNotAnswer() {} }, activity).searchByTitle(activity, activity.search);
} };
w.$('.view--kinopub-personal').remove();
full({ ...event, data: { movie: englishMovie } });
button = w.document.querySelector('.view--kinopub-personal');
button.dispatchEvent(new w.Event('hover:enter', { bubbles: true }));
assert.equal(passedMovie, englishMovie, 'source button forwards the actual selected card');
assert.equal(passedMovie.name, 'The Apothecary Diaries', 'displayed English card was not renamed');
assert.deepEqual(selectedItems, [95137], 'English card resolves to the correct KinoPub identity through its aliases');
console.log('English catalogue card -> actual KinoPub button -> correct item 95137, without renaming the card.');
w.close();
