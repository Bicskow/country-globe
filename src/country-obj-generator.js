const fs = require('node:fs');
const path = require('node:path');
const { countriesFor, position, resolutions } = require('./country-geometry');

function outline(name, polygons) {
  const lines = [];
  let object = 0;
  let index = 1;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      lines.push(`o ${object++}_${name}`);
      const first = index;
      for (const point of ring) {
        lines.push(
          'v ' +
            position(point)
              .map(Math.fround)
              .join(' '),
        );
        index++;
      }
      // Preserve the project's paired border indices and close each ring independently.
      const indices = [first];
      for (let i = first + 1; i < index - 1; i++) indices.push(i, i);
      indices.push(index - 1, first);
      lines.push('l ' + indices.join(' '));
    }
  }
  return lines.join('\n') + '\n';
}

// Validate every input before overwriting any previous outlines.
const outputs = resolutions.map(resolution => [resolution, countriesFor(resolution)]);
for (const [resolution, files] of outputs) {
  const folder = path.join('flatobj', resolution);
  fs.mkdirSync(folder, { recursive: true });
  for (const [name, polygons] of files) {
    fs.writeFileSync(path.join(folder, name + '.obj'), outline(name, polygons));
  }
  console.log(`${folder}: ${files.size} outlines`);
}
