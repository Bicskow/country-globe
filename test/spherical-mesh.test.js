const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Vector3, Ray } = require('three');
const { mesh } = require('../src/spherical-mesh');
const { position } = require('../src/country-geometry');

function covers({ vertices, faces }, lat, lon) {
  const point = new Vector3(...position([lon, lat]));
  const ray = new Ray(point.clone().multiplyScalar(2), point.normalize().negate());
  return faces.some(([a, b, c]) => ray.intersectTriangle(vertices[a], vertices[b], vertices[c], true, new Vector3()));
}

test('curved faces clear the ocean, face outwards and leave an enclave open', () => {
  const country = mesh([
    [
      [-10, -10],
      [10, -10],
      [10, 10],
      [-10, 10],
      [-10, -10],
    ],
    [
      [-1, -1],
      [-1, 1],
      [1, 1],
      [1, -1],
      [-1, -1],
    ],
  ]);
  assert(country.minRadius > 4.99);
  assert(covers(country, 5, 5));
  assert(!covers(country, 0, 0));
  assert(!covers(country, 12, 0));
  for (const face of country.faces) {
    const [a, b, c] = face.map(i => country.vertices[i]);
    assert(
      b
        .clone()
        .sub(a)
        .cross(c.clone().sub(a))
        .dot(a) > 0,
    );
  }
});

test('a date-line crossing uses the short arc', () => {
  const island = mesh([
    [
      [178, 1],
      [-178, 1],
      [-178, 5],
      [178, 5],
      [178, 1],
    ],
  ]);
  assert(covers(island, 3, 179));
  assert(covers(island, 3, -179));
  assert(!covers(island, 3, 175));
});

test('a polar closing seam does not cut a hole at the south pole', () => {
  const cap = mesh([
    [
      [180, -84],
      [180, -90],
      [-180, -90],
      [-180, -84],
      [-90, -82],
      [0, -83],
      [90, -82],
      [180, -84],
    ],
  ]);
  assert(covers(cap, -89.99, 60));
  assert(!covers(cap, -80, 60));
});
