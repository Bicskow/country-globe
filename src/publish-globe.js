const fs = require('node:fs');
const path = require('node:path');
const { readLayers, radius, resolutions } = require('./country-geometry');
const { exportCountry } = require('./country-mesh-generator');

const metadataFile = path.join('resources', 'countries.json');
const staging = path.join('generated', '.publish');
const backup = path.join(staging, 'backup');

function validateMetadata(metadata, layers, codesByName) {
  const detailed = layers.get('10m');
  if (!metadata || Array.isArray(metadata) || Object.keys(metadata).length !== detailed.size) {
    throw new Error('Preview country list differs from the 10m boundaries');
  }
  for (const name of detailed.keys()) {
    const entry = metadata[name];
    if (
      entry?.adm0_a3 !== codesByName.get(name) ||
      entry.fileName !== name + '.obj' ||
      ![entry.lat, entry.lng, entry.zoom].every(Number.isFinite) ||
      Math.abs(entry.lat) > 90 ||
      Math.abs(entry.lng) > 180 ||
      entry.zoom <= radius ||
      !/^#[0-9a-f]{6}$/i.test(entry.color) ||
      !entry['10m']
    ) {
      throw new Error(`Invalid preview metadata for ${name}`);
    }
    for (const scale of resolutions) {
      if (typeof entry[scale] !== 'boolean' || (entry[scale] && !layers.get(scale).has(name))) {
        throw new Error(`Invalid ${scale} mesh availability for ${name}`);
      }
    }
  }
}

function stagePreview(json) {
  const { layers, codesByName } = readLayers();
  const metadata = JSON.parse(json);
  validateMetadata(metadata, layers, codesByName);
  fs.mkdirSync(path.join(staging, 'resources'));
  fs.writeFileSync(path.join(staging, metadataFile), json);

  // Preserve unrelated files while replacing only the managed OBJ files.
  fs.cpSync('3dobj', path.join(staging, '3dobj'), {
    recursive: true,
    filter(file) {
      const parts = path.relative('3dobj', file).split(path.sep);
      return !(parts.length === 2 && resolutions.includes(parts[0]) && file.endsWith('.obj'));
    },
  });
  const stats = { minRadius: radius, faces: 0 };
  for (const [scale, countries] of layers) {
    const folder = path.join('3dobj', scale);
    fs.mkdirSync(path.join(staging, folder), { recursive: true });
    for (const [name, polygons] of countries) {
      const file = path.join(folder, name + '.obj');
      const data = fs.readFileSync(path.join('generated', file), 'utf8');
      if (data !== exportCountry(name, polygons, stats)) {
        throw new Error(`Preview mesh differs from the current boundaries: ${file}. Run npm run generate:meshes.`);
      }
      fs.writeFileSync(path.join(staging, file), data);
    }
  }
  return Object.keys(metadata).length;
}

function install() {
  fs.mkdirSync(path.join(backup, 'resources'), { recursive: true });
  const moves = [];
  function move(from, to) {
    fs.renameSync(from, to);
    moves.push({ from, to });
  }
  try {
    for (const target of ['3dobj', metadataFile]) {
      move(target, path.join(backup, target));
      move(path.join(staging, target), target);
    }
  } catch (error) {
    for (const { from, to } of moves.reverse()) fs.renameSync(to, from);
    throw error;
  }
}

const preview = path.join('generated', metadataFile);
if (!fs.existsSync(preview)) throw new Error('Missing globe preview. Run npm run generate:meshes first.');
// A second publisher must never overwrite an active or interrupted backup.
fs.mkdirSync(staging);
let published = false;
try {
  const count = stagePreview(fs.readFileSync(preview, 'utf8'));
  install();
  published = true;
  console.log(`Published ${count} countries and territories to the default globe.`);
} finally {
  if (published || !['3dobj', metadataFile].some(file => fs.existsSync(path.join(backup, file)))) {
    fs.rmSync(staging, { recursive: true, force: true });
  } else {
    console.error(`Restore interrupted publication from ${backup} before retrying.`);
  }
}
