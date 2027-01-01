# Country Globe

Country Globe is a web component to display and highlight countries on a 3D globe.
The project uses ThreeJS/WebGL for 3D rendering

<p align="center">
   <a href="https://bicskow.github.io/country-globe/examples/"><img width="48%" src="https://bicskow.github.io/country-globe/examples/country_globe.png"></a>
</p>

## Quick Start

```
<div id="container"></div>
<script src="/js/country-globe-web.js"></script>
<script>
    var container = document.getElementById('container');
    var cg = new CountryGlobe(container);
</script>
```

## Features
- Highlight a country on the globe
- Rotate the globe to show a specific country
- Rotate and zoom with mouse
- Detect which country is clicked by the user

## Generate and compare the JavaScript meshes

With Git and Node.js 20 installed, run the following from the project root.

```sh
git submodule update --init -- vendor/geojson-regions
npm ci
npm run generate:meshes
python3 -m http.server 8000 --bind 127.0.0.1
```

Compare the [JavaScript preview](http://127.0.0.1:8000/?mesh=js) with the
[default globe](http://127.0.0.1:8000/). Both views use 10m boundaries.
The preview writes all three resolutions to `generated/3dobj/` and metadata
to `generated/resources/countries.json`. Git ignores these outputs.

The [GeoJSON Regions](https://github.com/AshKyd/geojson-regions) submodule
pins the boundary revision used for the checked-in outlines. If you cloned
with `git clone --recurse-submodules`, you can skip the first command.
Both generators read the default 10m, 50m and 110m files from
`vendor/geojson-regions/static/countries/<scale>/all.geojson.br` with an
uncompressed `all.geojson` fallback. Once initialized, the submodule works offline.

Run `npm run update:globe` to fetch the latest upstream revision and rebuild
the preview. After reviewing it, run `npm run publish:globe` to replace the
default globe’s OBJ files under `3dobj/` and its `resources/countries.json`.
This removes obsolete meshes. The command checks the preview metadata and
compares each mesh with the local submodule before replacing any files.
It works offline. If validation fails, rebuild with `npm run generate:meshes`
and review the preview again.

Review the changes with `git status` and commit the published assets along
with any updated submodule reference. Only the Blender workflow needs
`npm run generate:flat`.

The 10m dataset determines preview membership. Each refresh removes obsolete
preview entries and meshes. The generator matches settings by Natural Earth’s
`adm0_a3` code. When the upstream name changes, the preview uses the new name
for the country list and OBJ filename while keeping the saved camera and color
settings. Existing entries in `resources/countries.json` take priority, followed
by saved preview entries. Their settings remain intact,
even if adjacent countries already share a color.

For new entries only, the generator chooses a color distinct from neighbors
across the three resolutions. It fits the camera to the outline, prioritizing
the main landmass for widely dispersed islands. Selecting a new entry from the
list also shows its location on a regional map.

The generator reads GeoJSON directly, keeping islands and holes grouped by
polygon. It projects each polygon onto a local plane for Three.js triangulation,
then subdivides long edges on the sphere and checks each triangle against the
ocean radius. The projection requires each polygon to fit in a hemisphere.
Run `npm test` to exercise the generators with small fixtures.

## Regenerating the Blender inputs

Run `npm run generate:flat` to write the outlines under `flatobj/<scale>/`.
The default globe loads meshes from `3dobj/`. After exporting those separately
with Blender, run `npm run generate:metadata` to refresh resolution flags in
`resources/countries.json`. This preserves colors, camera settings and the curated
country list. This separate Blender workflow leaves the JavaScript preview alone.

## License

All source code is licensed under the [MIT licence][mit].

Country boundaries and the OBJ meshes derived from them use
[GeoJSON Regions by AshKyd](https://github.com/AshKyd/geojson-regions),
which is released under the [Unlicense](https://github.com/AshKyd/geojson-regions/blob/main/LICENSE).
The original boundary data comes from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)
and is in the public domain.


[mit]: https://opensource.org/licenses/MIT
