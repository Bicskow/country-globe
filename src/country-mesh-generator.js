const fs = require('node:fs');
const path = require('node:path');
const { readLayers, radius } = require('./country-geometry');
const { previewMetadata } = require('./preview-metadata');
const { mesh } = require('./spherical-mesh');

// Keep the experimental assets separate from the Blender output.
const root = 'generated';

function exportCountry(name, polygons, stats) {
  // CountryGlobe reads the country name from the material library reference.
  const lines = [`mtllib ${name}.mtl`, `o ${name}`];
  let offset = 1;
  for (const polygon of polygons) {
    const { vertices, faces, minRadius } = mesh(polygon);
    stats.minRadius = Math.min(stats.minRadius, minRadius);
    stats.faces += faces.length;
    for (const v of vertices) {
      // Nine significant digits round-trip a Float32 exactly.
      lines.push(
        'v ' +
          v
            .toArray()
            .map(x => x.toPrecision(9))
            .join(' '),
      );
      lines.push(
        'vn ' +
          v
            .toArray()
            .map(x => (x / radius).toFixed(6))
            .join(' '),
      );
    }
    for (const face of faces) {
      lines.push('f ' + face.map(i => `${offset + i}//${offset + i}`).join(' '));
    }
    offset += vertices.length;
  }
  return lines.join('\n') + '\n';
}

function generateMeshes({ layers, codesByName }) {
  const file = path.join(root, 'resources', 'countries.json');
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  const original = JSON.parse(fs.readFileSync('resources/countries.json', 'utf8'));
  const metadata = previewMetadata(layers, codesByName, original, previous);

  // Finish all triangulation before publishing any replacements.
  fs.mkdirSync(root, { recursive: true });
  const staging = fs.mkdtempSync(path.join(root, '.meshes-'));
  try {
    for (const [resolution, countries] of layers) {
      const folder = path.join(staging, resolution);
      const stats = { minRadius: radius, faces: 0 };
      fs.mkdirSync(folder);
      for (const [name, polygons] of countries) {
        try {
          fs.writeFileSync(path.join(folder, name + '.obj'), exportCountry(name, polygons, stats));
        } catch (error) {
          throw new Error(`${resolution} ${name}: ${error.message}`, { cause: error });
        }
      }
      console.log(
        `${resolution}: ${countries.size} meshes, ${stats.faces} triangles, minimum radius ${stats.minRadius.toFixed(
          6,
        )}`,
      );
    }

    for (const [resolution, countries] of layers) {
      const folder = path.join(root, '3dobj', resolution);
      fs.mkdirSync(folder, { recursive: true });
      for (const name of countries.keys()) {
        const obj = name + '.obj';
        fs.renameSync(path.join(staging, resolution, obj), path.join(folder, obj));
      }
      for (const obj of fs.readdirSync(folder)) {
        if (obj.endsWith('.obj') && !countries.has(obj.slice(0, -4))) fs.unlinkSync(path.join(folder, obj));
      }
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(metadata, null, 4));
    console.log(`${Object.keys(metadata).length} selectable countries and territories`);
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
}

if (require.main === module) generateMeshes(readLayers());

module.exports = { exportCountry };
