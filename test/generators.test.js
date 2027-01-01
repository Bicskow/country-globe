const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { brotliCompressSync } = require('node:zlib');

function workspace(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'country-globe-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  return {
    write(file, data) {
      const target = path.join(cwd, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data);
    },
    read: file => fs.readFileSync(path.join(cwd, file), 'utf8'),
    run: script => execFileSync(process.execPath, [path.resolve(__dirname, '../src', script)], { cwd, stdio: 'pipe' }),
  };
}

test('flat generation reads both formats, uses upstream names and separates rings', t => {
  const { write, read, run } = workspace(t);
  const ring = [
    [0, 0],
    [90, 0],
    [0, 90],
    [0, 0],
  ];
  const feature = {
    properties: { admin: 'Czechia', adm0_a3: 'CZE' },
    geometry: { type: 'MultiPolygon', coordinates: [[ring], [ring]] },
  };
  const compressed = brotliCompressSync(JSON.stringify({ features: [feature] }));
  for (const scale of ['10m', '50m']) write(`vendor/geojson-regions/static/countries/${scale}/all.geojson.br`, compressed);
  const plain = 'vendor/geojson-regions/static/countries/110m/all.geojson';
  const polygon = { properties: { ADMIN: 'Example', ADM0_A3: 'EXA' }, geometry: { type: 'Polygon', coordinates: [ring] } };
  write(plain, JSON.stringify({ features: [polygon] }));
  run('country-obj-generator.js');

  const obj = read('flatobj/10m/Czechia.obj');
  assert.equal(obj, read('flatobj/50m/Czechia.obj'));
  assert.deepEqual(obj.match(/^l .+$/gm), ['l 1 2 2 3 3 4 1', 'l 5 6 6 7 7 8 5']);
  assert.match(read('flatobj/110m/Example.obj'), /^o 0_Example\nv 5 0 0\n/);

  write('flatobj/10m/Czechia.obj', 'previous output');
  write(plain, JSON.stringify({ features: [polygon, polygon] }));
  assert.throws(() => run('country-obj-generator.js'), /duplicate adm0_a3/);
  assert.equal(read('flatobj/10m/Czechia.obj'), 'previous output');
});

test('metadata follows exported meshes without resetting settings or adding excluded countries', t => {
  const { write, read, run } = workspace(t);
  const file = 'resources/countries.json';
  const settings = { fileName: 'Hungary.obj', color: '#123456', lat: 47, lng: 20, zoom: 12.5 };
  write(file, JSON.stringify({ Hungary: { ...settings, '110m': true } }));
  write('3dobj/10m/Hungary.obj', '');
  write('3dobj/50m/Hungary.obj', '');
  write('3dobj/110m/Excluded.obj', '');
  write('flatobj/110m/Hungary.obj', '');
  run('country-json-generator.js');
  assert.deepEqual(JSON.parse(read(file)), { Hungary: { ...settings, '10m': true, '50m': true, '110m': false } });
});

test('the preview exports all islands with global indices and leaves the Blender assets alone', t => {
  const { write, read, run } = workspace(t);
  const island = [
    [0, 0],
    [0.2, 0],
    [0, 0.2],
    [0, 0],
  ];
  const shifted = island.map(([x, y]) => [x + 4, y]);
  const feature = {
    properties: { admin: 'Test Islands', adm0_a3: 'TST' },
    geometry: { type: 'MultiPolygon', coordinates: [[island], [shifted]] },
  };
  for (const scale of ['10m', '50m', '110m']) {
    write(`vendor/geojson-regions/static/countries/${scale}/all.geojson`, JSON.stringify({ features: [feature] }));
  }
  const metadata = JSON.stringify({ 'Test Islands': { fileName: 'Test Islands.obj', '10m': false } });
  write('resources/countries.json', metadata);
  write('3dobj/10m/Test Islands.obj', 'original');
  run('country-mesh-generator.js');
  const obj = read('generated/3dobj/10m/Test Islands.obj');
  assert.match(obj, /^mtllib Test Islands\.mtl\n/);
  const faces = obj.match(/^f .+$/gm);
  assert.equal(faces.length, 2);
  assert.match(faces[1], /^f( ([456])\/\/\2){3}$/);
  const generated = JSON.parse(read('generated/resources/countries.json'));
  assert.deepEqual(generated['Test Islands'], {
    fileName: 'Test Islands.obj',
    adm0_a3: 'TST',
    '10m': true,
    '50m': true,
    '110m': true,
  });
  assert.equal(read('3dobj/10m/Test Islands.obj'), 'original');
  assert.equal(read('resources/countries.json'), metadata);
});

test('upstream additions and removals sync while existing settings survive repeated runs', t => {
  const { write, read, run } = workspace(t);
  const old = {
    adm0_a3: 'OLD',
    fileName: 'Old.obj',
    lat: 12,
    lng: 23,
    zoom: 31,
    color: '#e7e7e7',
    '10m': true,
    '50m': true,
    '110m': true,
    custom: 'keep',
  };
  write('resources/countries.json', JSON.stringify({ Old: old, Gone: { fileName: 'Gone.obj' } }));
  function update(names) {
    for (const scale of ['10m', '50m', '110m']) {
      const features = names.map((admin, i) => ({
        properties: { admin, adm0_a3: ['OLD', 'NEW', 'ADD'][i] },
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [i, 0],
              [i + 1, 0],
              [i + 1, 1],
              [i, 1],
              [i, 0],
            ],
          ],
        },
      }));
      write(`vendor/geojson-regions/static/countries/${scale}/all.geojson`, JSON.stringify({ features }));
    }
    run('country-mesh-generator.js');
    return JSON.parse(read('generated/resources/countries.json'));
  }
  const first = update(['Old', 'New', 'Another']);
  assert.deepEqual(Object.keys(first), ['Another', 'New', 'Old']);
  assert.deepEqual(first.Old, old);
  assert.notEqual(first.New.color.toLowerCase(), old.color);
  assert.notEqual(first.New.color, first.Another.color);
  assert.equal(first.New['110m'], true);
  assert.equal(first.New.lat, 0.5);
  assert.equal(first.New.lng, 1.5);
  assert(first.New.zoom > 5 && first.New.zoom < 8);
  first.New.zoom = 13;
  first.New.color = '#BEAD01';
  write('generated/resources/countries.json', JSON.stringify(first));
  const next = update(['Old', 'New']);
  assert.deepEqual(next, { Old: old, New: first.New });
  const renamed = update(['Renamed', 'New Name']);
  assert.deepEqual(renamed.Renamed, { ...old, fileName: 'Renamed.obj' });
  assert.deepEqual(renamed['New Name'], { ...first.New, fileName: 'New Name.obj' });
  assert.equal(first.New.adm0_a3, 'NEW');
  for (const scale of ['10m', '50m', '110m']) {
    assert.match(read(`generated/3dobj/${scale}/Renamed.obj`), /^mtllib Renamed\.mtl/);
    assert.throws(() => read(`generated/3dobj/${scale}/Old.obj`), { code: 'ENOENT' });
    assert.throws(() => read(`generated/3dobj/${scale}/Another.obj`), { code: 'ENOENT' });
  }
});

test('framing handles the date line and tiny islands, and colors respect enclaves', () => {
  const { previewMetadata } = require('../src/preview-metadata');
  const box = (x, y, w) => [
    [x, y],
    [x + w, y],
    [x + w, y + w],
    [x, y + w],
    [x, y],
  ];
  const enclave = box(0, 0, 0.002);
  const countries = new Map([
    ['Tiny', [[enclave]]],
    ['Surrounding', [[box(-5, -5, 10), enclave]]],
    [
      'Date line',
      [
        [
          [
            [179, 1],
            [-179, 1],
            [-179, 3],
            [179, 3],
            [179, 1],
          ],
        ],
      ],
    ],
  ]);
  const m = previewMetadata(
    new Map([
      ['10m', countries],
      ['50m', new Map()],
      ['110m', new Map()],
    ]),
    new Map([['Surrounding', 'SUR'], ['Tiny', 'TNY'], ['Date line', 'DAT']]),
    { Surrounding: { color: '#E7E7E7' } },
  );
  assert.notEqual(m.Tiny.color, m.Surrounding.color);
  assert.equal(m.Tiny['50m'], false);
  assert(m.Tiny.zoom > 5 && m.Tiny.zoom < 5.01);
  assert.equal(Math.abs(m['Date line'].lng), 180);
  assert(m['Date line'].zoom < 10);
});

test('color selection detects partial borders even without matching vertices', () => {
  const { previewMetadata } = require('../src/preview-metadata');
  const fixed = [
    [
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [0, 0],
      ],
    ],
  ];
  const added = [
    [
      [
        [0.2, 0],
        [0.6, 0],
        [0.4, -1],
        [0.2, 0],
      ],
    ],
  ];
  const countries = new Map([
    ['Fixed', fixed],
    ['Added', added],
  ]);
  const layers = new Map(['10m', '50m', '110m'].map(scale => [scale, countries]));
  const data = previewMetadata(layers, new Map([['Fixed', 'FIX'], ['Added', 'ADD']]), { Fixed: { color: '#E7E7E7' } });
  assert.notEqual(data.Added.color, data.Fixed.color);
});

test('publish validates the whole preview before replacing the default globe', t => {
  const { write, read, run } = workspace(t);
  const feature = {
    properties: { admin: 'Island', adm0_a3: 'ISL' },
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]] },
  };
  const scales = ['10m', '50m', '110m'];
  for (const scale of scales) {
    write(`vendor/geojson-regions/static/countries/${scale}/all.geojson`, JSON.stringify({ features: [feature] }));
    write(`3dobj/${scale}/Old.obj`, 'old');
  }
  write('resources/countries.json', '{}');
  write('3dobj/10m/notes.txt', 'keep');
  const publish = () => run('publish-globe.js');
  assert.throws(publish, /Missing globe preview/);
  run('country-mesh-generator.js');
  const file = 'generated/resources/countries.json';
  const json = read(file);
  write(file, '{}');
  assert.throws(publish, /country list/);
  write(file, json);
  const last = 'generated/3dobj/110m/Island.obj';
  const mesh = read(last);
  write(last, mesh.slice(0, -10));
  assert.throws(publish, /Preview mesh differs/);
  assert.equal(read('resources/countries.json'), '{}');
  assert.equal(read('3dobj/10m/Old.obj'), 'old');
  assert.throws(() => read('3dobj/10m/Island.obj'), { code: 'ENOENT' });

  write(last, mesh);
  publish();
  publish();
  assert.equal(read('resources/countries.json'), json);
  assert.equal(read('3dobj/10m/notes.txt'), 'keep');
  for (const scale of scales) {
    const obj = `3dobj/${scale}/Island.obj`;
    assert.equal(read(obj), read('generated/' + obj));
    assert.throws(() => read(`3dobj/${scale}/Old.obj`), { code: 'ENOENT' });
  }
});

test('publish follows changes in coarse mesh availability while preserving camera and color', t => {
  const { write, read, run } = workspace(t);
  const island = {
    properties: { admin: 'Island', adm0_a3: 'ISL' },
    geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]] },
  };
  const mainland = { ...island, properties: { admin: 'Mainland', adm0_a3: 'MLD' } };
  const existing = {
    adm0_a3: 'ISL', fileName: 'Island.obj', color: '#123456', lat: 1, lng: 2, zoom: 11,
    '10m': true, '50m': true, '110m': false,
  };
  write('resources/countries.json', JSON.stringify({ Island: existing }));
  write('3dobj/50m/Island.obj', 'old');
  for (const scale of ['10m', '50m', '110m']) {
    const features = scale === '50m' ? [mainland] : [mainland, island];
    write(`vendor/geojson-regions/static/countries/${scale}/all.geojson`, JSON.stringify({ features }));
  }
  run('country-mesh-generator.js');
  run('publish-globe.js');
  const published = JSON.parse(read('resources/countries.json'));
  assert.deepEqual(published.Island, { ...existing, '50m': false, '110m': true });
  assert.throws(() => read('3dobj/50m/Island.obj'), { code: 'ENOENT' });
  assert.match(read('3dobj/110m/Island.obj'), /^mtllib Island.mtl/);
});
