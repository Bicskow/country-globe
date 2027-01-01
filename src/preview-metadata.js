const { radius, resolutions } = require('./country-geometry');

const palette = ['#E7E7E7', '#D9D980', '#C2A78B', '#CEFFAD', '#EDB8AC', '#C3B4EB', '#91D6D1'];

// A border may be split into different segments on its two sides. Check
// endpoints against whole edges, including holes and point contacts.
const tolerance = 1e-6;
function onEdge(x, y, { x1, y1, x2, y2 }) {
  if (
    x < Math.min(x1, x2) - tolerance ||
    x > Math.max(x1, x2) + tolerance ||
    y < Math.min(y1, y2) - tolerance ||
    y > Math.max(y1, y2) + tolerance
  )
    return false;
  const cross = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
  return Math.abs(cross) <= tolerance * Math.hypot(x2 - x1, y2 - y1);
}

function touches(a, b) {
  return onEdge(a.x1, a.y1, b) || onEdge(a.x2, a.y2, b) || onEdge(b.x1, b.y1, a) || onEdge(b.x2, b.y2, a);
}

// Only index new territories. A small geographic grid keeps the search local.
function visitEdges(name, polygons, visit) {
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const [x1, y1] = ring[i - 1];
        const [lng, y2] = ring[i];
        const x2 = lng - 360 * Math.round((lng - x1) / 360);
        const west = Math.floor((Math.min(x1, x2) - tolerance) * 10);
        const east = Math.floor((Math.max(x1, x2) + tolerance) * 10);
        const south = Math.floor((Math.min(y1, y2) - tolerance) * 10);
        const north = Math.floor((Math.max(y1, y2) + tolerance) * 10);
        for (let x = west; x <= east; x++) {
          // Wrap grid cells and their coordinates together at the date line.
          const offset = Math.floor((x + 1800) / 3600) * 360;
          const edge = { name, x1: x1 - offset, y1, x2: x2 - offset, y2 };
          for (let y = south; y <= north; y++) visit((x - offset * 10) * 2000 + y, edge);
        }
      }
    }
  }
}

function findNeighbors(countries, neighbors) {
  const cells = new Map();
  for (const name of neighbors.keys()) {
    if (!countries.has(name)) continue;
    visitEdges(name, countries.get(name), (key, edge) => {
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(edge);
    });
  }
  if (!cells.size) return;
  for (const [name, polygons] of countries) {
    visitEdges(name, polygons, (key, edge) => {
      const candidates = cells.get(key);
      if (!candidates) return;
      for (const other of candidates) {
        if (other.name === name) continue;
        const adjacent = neighbors.get(other.name);
        if (!adjacent.has(name) && touches(edge, other)) adjacent.add(name);
      }
    });
  }
}

function chooseColor(adjacent, metadata) {
  const used = new Set([...adjacent].map(name => metadata[name]?.color?.toUpperCase()));
  const available = palette.find(color => !used.has(color));
  if (available) return available;
  // A fixed set of neighboring colors may exhaust the original map palette.
  for (let i = 0; ; i++) {
    const color =
      '#' +
      ((0xd6ac91 + i * 0x172b3d) & 0xffffff)
        .toString(16)
        .padStart(6, '0')
        .toUpperCase();
    if (!used.has(color)) return color;
  }
}

function bounds(points, origin) {
  let west = Infinity,
    east = -Infinity,
    south = Infinity,
    north = -Infinity;
  for (const [lng, lat] of points) {
    const x = origin + ((lng - origin + 540) % 360) - 180;
    west = Math.min(west, x);
    east = Math.max(east, x);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const lat = (south + north) / 2;
  const width = (east - west) * Math.cos((lat * Math.PI) / 180);
  return { lat, lng: (((west + east) / 2 + 540) % 360) - 180, extent: Math.max(north - south, width) };
}

function framing(polygons) {
  // Focus on the main landmass if distant islands would make it too small.
  const rings = polygons.map(polygon => polygon[0]);
  const main = rings.map(ring => bounds(ring, ring[0][0])).sort((a, b) => b.extent - a.extent)[0];
  const full = bounds(rings.flat(), main.lng);
  const { lat, lng, extent } = full.extent > 4 * main.extent ? main : full;
  // Fit the longer dimension into roughly 40% of a square, 10-degree camera.
  const halfAngle = (Math.min(90, extent / 2) * Math.PI) / 180;
  const distance = (radius * Math.sin(halfAngle)) / (0.4 * Math.tan((5 * Math.PI) / 180));
  return { lat, lng, zoom: Math.min(75, radius + Math.max(0.001, distance)) };
}

function settingsByCode(metadata, codesByName) {
  const settings = new Map();
  for (const [name, entry] of Object.entries(metadata)) {
    // Older metadata only had display names.
    const code = entry.adm0_a3 || codesByName.get(name);
    if (code) settings.set(code, entry);
  }
  return settings;
}

function previewMetadata(layers, codesByName, original, previous = {}) {
  const curated = settingsByCode(original, codesByName);
  const saved = settingsByCode(previous, codesByName);
  const detailed = layers.get('10m');
  const names = [...detailed.keys()].sort();
  const result = Object.create(null);
  const neighbors = new Map();
  for (const name of names) {
    const code = codesByName.get(name);
    const existing = curated.get(code) || saved.get(code);
    if (existing) {
      result[name] = { ...existing, adm0_a3: code, fileName: name + '.obj' };
    } else {
      neighbors.set(name, new Set());
    }
  }
  if (neighbors.size) {
    for (const countries of layers.values()) findNeighbors(countries, neighbors);
    for (const [name, adjacent] of neighbors) {
      result[name] = {
        adm0_a3: codesByName.get(name),
        fileName: name + '.obj',
        ...framing(detailed.get(name)),
        color: chooseColor(adjacent, result),
        locator: true,
      };
    }
  }
  for (const name of names) {
    for (const resolution of resolutions) result[name][resolution] = layers.get(resolution).has(name);
  }
  return Object.fromEntries(names.map(name => [name, result[name]]));
}

module.exports = { previewMetadata };
