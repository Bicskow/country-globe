const fs = require('node:fs');
const path = require('node:path');
const { brotliDecompressSync } = require('node:zlib');

function readFeatures(resolution) {
  const file = path.join('vendor', 'geojson-regions', 'static', 'countries', resolution, 'all.geojson');
  const data = fs.existsSync(file + '.br')
    ? brotliDecompressSync(fs.readFileSync(file + '.br'))
    : fs.readFileSync(file);
  const { features } = JSON.parse(data);
  if (!Array.isArray(features) || !features.length) {
    throw new Error(`No country features found for ${resolution}`);
  }
  return features;
}

const radius = 5;

function position([longitude, latitude]) {
  const lambda = (longitude * Math.PI) / 180;
  const phi = (latitude * Math.PI) / 180;
  const x = radius * Math.cos(phi) * Math.cos(-lambda);
  const y = radius * Math.sin(phi);
  const z = radius * Math.cos(phi) * Math.sin(-lambda);
  return [x, y, z];
}

function polygonsFor(name, geometry) {
  if (!geometry || !['Polygon', 'MultiPolygon'].includes(geometry.type)) {
    throw new Error(`Expected polygon geometry for ${name}`);
  }
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  if (!polygons.length) throw new Error(`Empty geometry for ${name}`);
  for (const polygon of polygons) {
    if (!polygon.length) throw new Error(`Empty polygon for ${name}`);
    for (const ring of polygon) {
      if (
        ring.length < 4 ||
        ring.some(
          ([lng, lat]) => !Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90,
        )
      ) {
        throw new Error(`Invalid coordinates for ${name}`);
      }
      const last = ring[ring.length - 1];
      if (ring[0][0] !== last[0] || ring[0][1] !== last[1]) {
        throw new Error(`Unclosed ring for ${name}`);
      }
    }
  }
  return polygons;
}

function countriesFor(resolution, namesByCode, codesByName) {
  const countries = new Map();
  for (const { properties, geometry } of readFeatures(resolution)) {
    const code = properties.adm0_a3 || properties.ADM0_A3;
    // Use the most detailed layer's name even if a coarser layer uses an older spelling.
    const name = namesByCode.get(code) || properties.admin || properties.ADMIN;
    const conflictingName = codesByName.has(name) && codesByName.get(name) !== code;
    if (typeof name !== 'string' || !name.trim() || /[/\\\r\n]/.test(name) || conflictingName) {
      throw new Error(`Invalid or duplicate country name in ${resolution}: ${name}`);
    }
    if (typeof code !== 'string' || !code.trim() || countries.has(name)) {
      throw new Error(`Invalid or duplicate adm0_a3 in ${resolution}: ${code}`);
    }
    namesByCode.set(code, name);
    codesByName.set(name, code);
    countries.set(name, polygonsFor(name, geometry));
  }
  return countries;
}

const resolutions = ['10m', '50m', '110m'];

function readLayers() {
  const namesByCode = new Map();
  const codesByName = new Map();
  const layers = new Map();
  for (const scale of resolutions) {
    layers.set(scale, countriesFor(scale, namesByCode, codesByName));
  }
  return { layers, codesByName };
}

module.exports = { readLayers, position, radius, resolutions };
