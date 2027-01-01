const fs = require('node:fs');
const path = require('node:path');

const metadata = path.join('resources', 'countries.json');
const countries = JSON.parse(fs.readFileSync(metadata, 'utf8'));
let changed = false;

// Keep the curated country list, coordinates, colors and zoom levels. Only
// advertise meshes that Blender has exported and the globe can actually load.
for (const resolution of ['10m', '50m', '110m']) {
  const folder = path.join('3dobj', resolution);
  const meshes = new Set(fs.readdirSync(folder).filter(file => file.endsWith('.obj')));
  if (!meshes.size) throw new Error(`No meshes found in ${folder}`);
  for (const country of Object.values(countries)) {
    const available = meshes.has(country.fileName);
    if (country[resolution] !== available) {
      country[resolution] = available;
      changed = true;
    }
  }
}

if (changed) fs.writeFileSync(metadata, JSON.stringify(countries, null, 4));
console.log(changed ? 'Updated mesh availability' : 'Mesh availability is up to date');
