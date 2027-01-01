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

## Globe modes

With Git, Node.js 20 and Python 3 installed, run these commands from the project root.

```sh
git submodule update --init -- vendor/geojson-regions
npm ci
python3 -m http.server 8000 --bind 127.0.0.1
```

Keep the server running and use a second terminal for the commands below.

| Mode | How to use it |
| --- | --- |
| [Default globe](http://127.0.0.1:8000/) | View the published meshes in `3dobj/` with settings from `resources/countries.json`. |
| [JavaScript preview](http://127.0.0.1:8000/?mesh=js) | Run `npm run generate:meshes` to rebuild all three resolutions in `generated/` from the local GeoJSON Regions submodule. Open the preview to compare it with the default globe. |
| Update | Run `npm run update:globe` to fetch the latest boundaries and rebuild the preview. The generator matches countries by `adm0_a3` so renamed countries keep their colors and camera settings. |
| Publish | After reviewing the preview, run `npm run publish:globe` to validate it, replace the default meshes and metadata, and remove obsolete meshes. Commit the published files and any updated submodule reference. |
| Blender outlines | Run `npm run generate:flat` to write outlines to `flatobj/` for Blender. |
| Blender metadata | After exporting meshes from Blender to `3dobj/`, run `npm run generate:metadata` to update the available resolutions for each existing country. |

Run `npm test` to check the generators and publishing workflow.

## License

All source code is licensed under the [MIT licence][mit].

Country boundaries and the OBJ meshes derived from them use
[GeoJSON Regions by AshKyd](https://github.com/AshKyd/geojson-regions),
which is released under the [Unlicense](https://github.com/AshKyd/geojson-regions/blob/main/LICENSE).
The original boundary data comes from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)
and is in the public domain.


[mit]: https://opensource.org/licenses/MIT
