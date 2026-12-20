'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = function checkSearch(resolve) {
  const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'security/fixtures/search', name + '-tmdb.json')));
  const frieren = fixture('frieren');
  const brat = fixture('brat');
  const cases = [frieren, brat, fixture('apothecary'),
    { name: 'Тьма', original_name: 'Dark', first_air_date: '2017-12-01' },
    { name: 'Монолог фармацевта', original_name: '薬屋のひとりごと', first_air_date: '2023-10-22' },
    { name: 'Во все тяжкие', original_name: 'Breaking Bad', first_air_date: '2008-01-20' },
    { name: 'Атака титанов', original_name: '進撃の巨人', first_air_date: '2013-04-07' },
    { name: 'Чернобыль', original_name: 'Chernobyl', first_air_date: '2019-05-06' },
    { title: 'Леон', original_title: 'Léon', release_date: '1994-09-14' }
  ];
  const imdb = movie => String(movie.imdb_id || movie.external_ids?.imdb_id || '').replace(/^tt/, '');
  const year = movie => Number((movie.first_air_date || movie.release_date).slice(0, 4));
  const title = movie => movie.name || movie.title;
  const original = movie => movie.original_name || movie.original_title;
  function candidate(movie, id, overrides) {
    return { id, title: title(movie) + ' / ' + original(movie), year: year(movie),
      type: movie.name ? 'serial' : 'movie', imdb: imdb(movie), ...overrides };
  }

  let seed = Number(process.env.KP_FUZZ_SEED || 20261219) >>> 0;
  const initialSeed = seed;
  function random(n) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 4294967296 * n); }
  function shuffled(xs) {
    const list = xs.slice();
    for (let i = list.length - 1; i; i--) { const j = random(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
    return list;
  }
  // The catalogue's English card must resolve through its real alternative titles.
  const englishCard = fixture('apothecary-en');
  const kpApothecary = { id: 95137, title: 'Монолог фармацевта / Kusuriya no Hitorigoto', year: 2023, type: 'serial', imdb: 26743760 };
  const displayedName = englishCard.name;
  const aliasesResult = resolve(englishCard, q => ({ items: q === 'Монолог фармацевта' || q === 'Kusuriya no Hitorigoto' ? [kpApothecary] : [] }));
  assert.deepEqual(aliasesResult.opened, [95137], 'English catalogue card resolves without rewriting its display name');
  assert.equal(englishCard.name, displayedName, 'lookup must not rename the selected card');

  for (let run = 0; run < 2000; run++) {
    const movie = structuredClone(cases[random(cases.length)]);
    const mode = random(6);
    const id = 10000 + run;
    const target = candidate(movie, id);
    const unrelated = candidate(movie, id + 100000, { title: 'Посторонняя история / Unrelated Story', year: year(movie) + 20, imdb: 99999999 });
    const sequel = candidate(movie, id + 200000, { title: title(movie) + ' 2 / Sequel', year: year(movie) + 3, imdb: 88888888 });
    let r;
    if (mode === 0) {
      // Different query responses, unrelated early hit, randomized result order.
      r = resolve(movie, (q, type) => ({ items: shuffled(type ? [unrelated] : [sequel, unrelated, target]) }));
      assert.deepEqual(r.opened, [id], `seed=${initialSeed}, run=${run}: correct identity after noisy early hit`);
    } else if (mode === 1) {
      // Missing external IDs: title/year/type, never a single-hit shortcut.
      delete movie.imdb_id; delete movie.external_ids; target.imdb = 0;
      r = resolve(movie, () => ({ items: shuffled([unrelated, sequel, target]) }));
      assert.deepEqual(r.opened, [id], `seed=${initialSeed}, run=${run}: title identity`);
    } else if (mode === 2) {
      r = resolve(movie, () => ({ items: [sequel] }));
      assert.deepEqual(r.opened, [], `seed=${initialSeed}, run=${run}: a sole sequel is not the requested work`);
      assert(r.choices.flat().includes(sequel.id), 'uncertain candidates remain available for explicit choice');
    } else if (mode === 3) {
      delete movie.imdb_id; delete movie.external_ids; target.imdb = 0;
      const duplicate = { ...target, id: id + 300000 };
      r = resolve(movie, () => ({ items: shuffled([target, duplicate, unrelated]) }));
      assert.deepEqual(r.opened, [], 'ambiguous releases never depend on API order');
      assert.deepEqual(r.choices.flat().sort((a, b) => a - b), [id, duplicate.id], 'both valid releases offered');
    } else if (mode === 4) {
      // The untyped first page repeats typed hits; page two must still be read.
      r = resolve(movie, (q, type, page) => ({ items: type || page === 1 ? [unrelated] : [target], pagination: { current: page, total: 2 } }));
      assert.deepEqual(r.opened, [id], 'pagination survives globally duplicate first-page candidates');
      assert(r.queries.some(q => q[2] === 2), 'page two requested');
    } else {
      r = resolve(movie, (q, type) => type ? 'fail' : ({ items: shuffled([unrelated, target]) }));
      assert.deepEqual(r.opened, [id], 'failed typed query does not discard later success');
    }
    assert(r.queries.length <= 120, 'bounded query/page budget');
    assert.equal(new Set(r.choices.flat()).size, r.choices.flat().length, 'choices deduplicated');
  }

  // Metadata identity conflicts override superficial title equality.
  const conflict = resolve(brat, () => ({ items: [candidate(brat, 123, { imdb: 9999999 })] }));
  assert.deepEqual(conflict.opened, [], 'conflicting IMDb ID cannot auto-open');
  const unknownYear = { name: '葬送のフリーレン', original_name: '葬送のフリーレン' };
  const foreign = resolve(unknownYear, () => ({ items: [{ id: 456, title: '薬屋のひとりごと', type: 'anime' }] }));
  assert.deepEqual(foreign.opened, [], 'two foreign titles must not match by both normalizing to empty');
  const empty = resolve(brat, () => ({ items: [] }));
  assert.deepEqual(empty.opened, [], 'empty results do not open an item');
  for (const [wanted, other] of [['はな', 'ばな'], ['길', '김'], ['العالم', 'العلم'], ['Май', 'Маи']]) {
    const movie = { name: wanted, original_name: wanted, first_air_date: '2020-01-01' };
    const r = resolve(movie, () => ({ items: [{ id: 1, title: other, year: 2020, type: 'serial' }, { id: 2, title: wanted, year: 2020, type: 'serial' }] }));
    assert.deepEqual(r.opened, [2], 'Unicode title identity: ' + wanted);
  }
  console.log(`OK   2000 seeded search fuzz cases, seed=${initialSeed}; identity, order, aliases, pages, failures and ambiguity`);
};
