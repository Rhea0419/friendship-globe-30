import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { geoContains } from 'd3-geo';

const require = createRequire(import.meta.url);
const { feature } = require('topojson-client');

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const topology = JSON.parse(fs.readFileSync(path.join(root, 'public/geo/countries-110m.json'), 'utf8'));
const land = feature(topology, topology.objects.land);

const points = [];
const seen = new Set();

function add(lat, lng) {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  if (seen.has(key)) return;
  seen.add(key);
  points.push([Number(lat.toFixed(3)), Number(lng.toFixed(3))]);
}

function polygonsOf(geo) {
  if (geo.type === 'FeatureCollection') return geo.features.flatMap((item) => polygonsOf(item));
  if (geo.type === 'Feature') return polygonsOf(geo.geometry);
  if (geo.type === 'Polygon') return [geo.coordinates];
  if (geo.type === 'MultiPolygon') return geo.coordinates;
  return [];
}

for (let lat = -84; lat <= 84; lat += 1.2) {
  const lngStep = 1.2 / Math.max(0.32, Math.cos((lat * Math.PI) / 180));
  for (let lng = -180; lng < 180; lng += lngStep) {
    if (geoContains(land, [lng, lat])) add(lat, lng);
  }
}

for (const polygon of polygonsOf(land)) {
  for (const ring of polygon) {
    for (let i = 0; i < ring.length - 1; i += 1) {
      const [lng1, lat1] = ring[i];
      const [lng2, lat2] = ring[i + 1];
      const span = Math.hypot(lng2 - lng1, lat2 - lat1);
      if (span > 25) continue;
      const steps = Math.max(1, Math.ceil(span / 0.55));
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        add(lat1 + (lat2 - lat1) * t, lng1 + (lng2 - lng1) * t);
      }
    }
  }
}

const cities = [
  ['北京', 39.9042, 116.4074],
  ['上海', 31.2304, 121.4737],
  ['丽江', 26.8721, 100.2299],
  ['东京', 35.6762, 139.6503],
  ['巴黎', 48.8566, 2.3522],
  ['雷克雅未克', 64.1466, -21.9426],
  ['因特拉肯', 46.6863, 7.8632],
  ['悉尼', -33.8688, 151.2093],
  ['圣托里尼', 36.3932, 25.4615],
];

function nearest(lat, lng) {
  let best = Infinity;
  for (const [plat, plng] of points) {
    const d = Math.hypot(plat - lat, plng - lng);
    if (d < best) best = d;
  }
  return best;
}

const checks = [
  ['Beijing land', geoContains(land, [116.4074, 39.9042])],
  ['Pacific ocean', !geoContains(land, [-160, 0])],
  ['Sydney land', geoContains(land, [151.2093, -33.8688])],
  ['Reykjavik land', geoContains(land, [-21.9426, 64.1466])],
];

for (const [name, ok] of checks) {
  if (!ok) {
    console.error(`Land check failed: ${name}`);
    process.exit(1);
  }
}

for (const [name, lat, lng] of cities) {
  const dist = nearest(lat, lng);
  console.log(`${name} nearest land point: ${dist.toFixed(2)}°`);
  if (dist > 2.4) {
    console.error(`City ${name} is too far from sampled land`);
    process.exit(1);
  }
}

const out = path.join(root, 'src/data/land-points.json');
fs.writeFileSync(out, JSON.stringify(points));

const width = 1200;
const height = 600;
const dots = points
  .map(([lat, lng]) => {
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.15" fill="#e8b892" />`;
  })
  .join('');
const marks = cities
  .map(([name, lat, lng]) => {
    const x = ((lng + 180) / 360) * width;
    const y = ((90 - lat) / 180) * height;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#ff7aa2" /><text x="${(x + 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" fill="#fff" font-size="12">${name}</text>`;
  })
  .join('');

fs.writeFileSync(
  '/tmp/land-preview.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#140c22"/>${dots}${marks}</svg>`,
);

console.log(`Wrote ${points.length} land points`);
