const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { brotliDecompressSync } = require('node:zlib');
const { resolutions } = require('./country-geometry');

async function update() {
  // Resolve HEAD once so all three files come from the same commit.
  const repo = 'AshKyd/geojson-regions';
  const head = execFileSync('git', ['ls-remote', `https://github.com/${repo}.git`, 'HEAD'], { encoding: 'utf8' });
  const revision = head.split(/\s/)[0];
  if (!/^[\da-f]{40}$/.test(revision)) throw new Error('Cannot resolve GeoJSON Regions HEAD');
  const downloads = await Promise.all(
    resolutions.map(async resolution => {
      const url = `https://raw.githubusercontent.com/${repo}/${revision}/static/countries/${resolution}/all.geojson.br`;
      const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      const data = Buffer.from(await response.arrayBuffer());
      const collection = JSON.parse(brotliDecompressSync(data));
      if (collection.type !== 'FeatureCollection' || !collection.features?.length)
        throw new Error(`Invalid data: ${url}`);
      return [resolution, data];
    }),
  );
  for (const [resolution, data] of downloads) {
    const folder = path.join('geojson-regions', 'countries', resolution);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, 'all.geojson.br'), data);
  }
  console.log(`GeoJSON Regions revision ${revision}`);
}

update().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
