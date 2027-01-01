const { ShapeUtils, Triangle, Vector2, Vector3 } = require('three');
const { position, radius } = require('./country-geometry');

const origin = new Vector3();
// Limit the angular extent of every edge to two degrees.
const maxEdgeSq = (2 * radius * Math.sin(Math.PI / 180)) ** 2;

// The GeoJSON cut along the date line doubles back to close the polar cap.
// On a sphere the two sides coincide. Keep the coastline and drop that seam.
function boundary(ring) {
  let points = ring.slice(0, -1);
  if (points.some(([, y]) => Math.abs(y) > 89.99) && points.some(([x]) => Math.abs(x) === 180)) {
    const seam = points.filter(([x]) => Math.abs(x) === 180);
    const coast = seam.reduce((a, b) => (Math.abs(a[1]) < Math.abs(b[1]) ? a : b));
    points = points.filter(point => point === coast || (Math.abs(point[1]) < 89.99 && Math.abs(point[0]) !== 180));
  }
  // Some simplified rings (notably Sudan at 110m) double back along a
  // straight segment. Remove zero-area spikes before bending it on the sphere.
  points = points.filter(([x, y], i) => {
    const [a, b] = points[(i + 1) % points.length];
    const [u, v] = points[(i + points.length - 1) % points.length];
    const dot = (a - x) * (u - x) + (b - y) * (v - y);
    const cross = (a - x) * (v - y) - (b - y) * (u - x);
    return dot <= 0 || Math.abs(cross) > 1e-10 * Math.hypot(a - x, b - y);
  });
  // Sample long borders in longitude/latitude before projecting. Round to the
  // same Float32 positions the browser will use before choosing diagonals.
  const vertices = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      [u, v] = points[(i + 1) % points.length];
    const delta = u - x > 180 ? u - x - 360 : u - x < -180 ? u - x + 360 : u - x;
    const steps = Math.ceil(Math.max(Math.abs(delta), Math.abs(v - y)) / 0.75);
    for (let j = 0; j < steps; j++) {
      const p = new Vector3(...position([x + (delta * j) / steps, y + ((v - y) * j) / steps]).map(Math.fround));
      // Merge sub-metre runs of near-identical border points, preserving tiny triangles.
      if (!vertices.length || vertices.at(-1).distanceToSquared(p) > 1e-12 || points.length === 3) vertices.push(p);
    }
  }
  if (vertices.length && vertices[0].equals(vertices.at(-1))) vertices.pop();
  if (vertices.length < 3) throw new Error('Collapsed polygon ring');
  return vertices;
}

// Gnomonic projection maps great-circle arcs to straight lines. One local
// projection per polygon avoids a longitude discontinuity at the date line.
function project(rings) {
  const center = rings[0].reduce((sum, p) => sum.add(p), new Vector3()).normalize();
  const axis = Math.abs(center.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const u = axis.cross(center).normalize();
  const v = new Vector3().crossVectors(center, u);
  return rings.map(ring =>
    ring.map(p => {
      const depth = p.dot(center);
      if (depth <= 0) throw new Error('Polygon exceeds the projection hemisphere');
      return new Vector2(p.dot(u) / depth, p.dot(v) / depth);
    }),
  );
}

function triangulate(polygon) {
  const rings = polygon.map(boundary);
  const projected = project(rings);
  const [outer, ...holes] = projected;
  const area = ring => Math.abs(ShapeUtils.area(ring));
  const expected = area(outer) - holes.reduce((sum, hole) => sum + area(hole), 0);
  const faces = ShapeUtils.triangulateShape(outer, holes);
  const points = projected.flat();
  const actual = faces.reduce((sum, [i, j, k]) => sum + area([points[i], points[j], points[k]]), 0);
  if (!faces.length || Math.abs(actual - expected) > Math.max(1e-14, expected * 1e-9)) {
    throw new Error(`Incomplete triangulation: ${actual} vs ${expected}`);
  }
  return { vertices: rings.flat(), faces };
}

// Always bisect the longest edge. Both neighboring faces eventually split
// the same edge and reuse its midpoint, so no cracks open between them.
function refine({ vertices, faces }) {
  const edge = new Vector3();
  const normal = new Vector3();
  const midpoints = new Map();
  const triangles = [];
  function split(i, j, k) {
    const a = vertices[i],
      b = vertices[j],
      c = vertices[k];
    const ab = a.distanceToSquared(b),
      bc = b.distanceToSquared(c),
      ca = c.distanceToSquared(a);
    if (Math.max(ab, bc, ca) <= maxEdgeSq) {
      const winding = normal
        .subVectors(b, a)
        .cross(edge.subVectors(c, a))
        .dot(a);
      if (winding === 0) return; // Collinear after Float32 rounding.
      triangles.push(winding > 0 ? [i, j, k] : [i, k, j]);
      return;
    }
    if (bc > ab && bc >= ca) [i, j, k] = [j, k, i];
    else if (ca > ab && ca > bc) [i, j, k] = [k, i, j];
    const key = i < j ? i + ':' + j : j + ':' + i;
    if (!midpoints.has(key)) {
      midpoints.set(key, vertices.length);
      const midpoint = vertices[i]
        .clone()
        .add(vertices[j])
        .setLength(radius);
      vertices.push(new Vector3(...midpoint.toArray().map(Math.fround)));
    }
    const m = midpoints.get(key);
    split(i, m, k);
    split(m, j, k);
  }
  for (const [i, j, k] of faces) split(i, j, k);
  return { vertices, faces: triangles };
}

// Shorten interior diagonals in convex pairs to reduce narrow slivers.
// An outline or hole edge has no opposite face, so it cannot be flipped.
function improve({ vertices, faces }) {
  const edge = new Vector3();
  const normal = new Vector3();
  function outward(a, b, c) {
    return (
      normal
        .subVectors(b, a)
        .cross(edge.subVectors(c, a))
        .dot(a) > 0
    );
  }
  for (let pass = 0; pass < 8; pass++) {
    const edges = new Map();
    const changed = new Set();
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      for (let j = 0; j < 3; j++) {
        const a = face[j],
          b = face[(j + 1) % 3],
          c = face[(j + 2) % 3];
        const opposite = edges.get(b * vertices.length + a);
        if (!opposite) {
          edges.set(a * vertices.length + b, [i, c]);
          continue;
        }
        const [other, d] = opposite;
        if (changed.has(other)) continue;
        if (vertices[c].distanceToSquared(vertices[d]) >= vertices[a].distanceToSquared(vertices[b])) continue;
        if (!outward(vertices[c], vertices[d], vertices[b]) || !outward(vertices[d], vertices[c], vertices[a]))
          continue;
        faces[i] = [c, d, b];
        faces[other] = [d, c, a];
        changed.add(i);
        changed.add(other);
        break;
      }
    }
    if (!changed.size) break;
  }
}

function mesh(polygon) {
  const initial = triangulate(polygon);
  improve(initial);
  const result = refine(initial);
  improve(result);

  const triangle = new Triangle();
  const nearest = new Vector3();
  const { vertices, faces } = result;
  let minRadius = radius;
  for (const [a, b, c] of faces) {
    triangle.set(vertices[a], vertices[b], vertices[c]).closestPointToPoint(origin, nearest);
    minRadius = Math.min(minRadius, nearest.length());
  }
  if (!faces.length || !(minRadius > 4.99)) throw new Error('Empty or submerged mesh');
  return { vertices, faces, minRadius };
}

module.exports = { mesh };
