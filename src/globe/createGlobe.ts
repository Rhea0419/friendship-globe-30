import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Memory } from '../data/memories';
import { facingQuaternion, greatCirclePoints, latLngToVector3 } from './coords';
import { publicUrl } from '../lib/publicUrl';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const EARTH_RADIUS = 1;
const MIN_RADIUS = 1.16;
const CITY_RADIUS = 2.05;
const MAX_RADIUS = 10;

export type GlobeHandle = {
  setMemories: (memories: Memory[]) => void;
  focusMemory: (id: string) => Promise<void>;
  resetView: () => Promise<void>;
  rotateBy: (dx: number, dy: number) => void;
  zoomBy: (delta: number) => void;
  setPalmZoom: (active: boolean) => void;
  getFacingMemoryId: () => string | null;
  setLabelsHidden: (hidden: boolean) => void;
  dispose: () => void;
  resize: () => void;
  /** Hide pins/arcs/labels until the opening light-stream reveal ignites them. */
  prepareReveal: () => void;
  /** Fire golden light streams from the front of the globe to each destination, igniting pins in year order. */
  playReveal: () => Promise<void>;
  /** Show everything immediately (skip intro). */
  skipReveal: () => void;
  /** Zoom into a city: fly there, glow its country outline, float its photos above it. */
  enterCity: (id: string) => Promise<void>;
  /** Pull back from city mode to the globe overview. */
  exitCity: () => Promise<void>;
  getCityId: () => string | null;
  getFocusId: () => string | null;
  setPhotoIndex: (index: number) => void;
  stepPhoto: (direction: -1 | 1) => number;
  getPhotoIndex: () => number;
  getPhotoCount: () => number;
  /** Zoom by a multiplicative factor (<1 zooms in). In overview, zooming in past a threshold enters the focused city. */
  zoomScale: (factor: number) => void;
  setFocusEnabled: (enabled: boolean) => void;
  /** Gesture rotation with inertia (radians). */
  gestureRotate: (dx: number, dy: number) => void;
  /** Immediately pause auto-rotation / idle spin (hand detected). */
  pauseAutoRotate: () => void;
  /** Focus + highlight the country under the screen centre. Returns its English name (or null over ocean). */
  focusCenterCountry: () => string | null;
  getCenterCountry: () => string | null;
  /** Memory id to zoom into for the currently focused country (falls back to nearest focused memory). */
  getCountryTargetMemoryId: () => string | null;
  getQuaternion: () => [number, number, number, number];
  getRadius: () => number;
  /** Screen-space bounds of the floating photo frames (CSS px), for tests. */
  getPhotoScreenBounds: () => Array<{ index: number; left: number; right: number; top: number; bottom: number }>;
  /** Zoom into any country by English name (works for countries without memories). */
  enterCountry: (name: string) => Promise<void>;
  /** Rotate the globe so the given country faces the screen centre (overview). */
  faceCountry: (name: string) => void;
  getExploreCountry: () => string | null;
  /** Memory id located in the given country, or null if it has no memories. */
  getCountryMemoryId: (country: string) => string | null;
  /** Globe diameter as a fraction of the viewport width (for tests). */
  getGlobeScreenFraction: () => number;
  isCountryExploring: () => boolean;
  /** Gesture mode: stop the idle auto-spin so a held-still focus is not rotated away. */
  setIdleSpinSuppressed: (suppressed: boolean) => void;
  /** Debug: id of the photo place the globe last settled on. */
  getSettledPhotoId: () => string | null;
  /** Debug: photo place nearest to the screen centre. */
  getNearestPhotoId: () => string | null;
  /** Debug: countries whose photo-region outlines are drawn. */
  getPhotoOutlineCountries: () => string[];
};

type GlobeOptions = {
  landPoints: Array<[number, number]>;
  onSelect: (id: string) => void;
  /** Several pins sit under the same tap; the page lets the user choose which one. */
  onCluster?: (ids: string[]) => void;
  onInteract: () => void;
  onPhotoTap?: (memoryId: string, index: number) => void;
  onFocusChange?: (id: string | null) => void;
  onCityChange?: (id: string | null) => void;
  onCountryFocus?: (country: string | null) => void;
};

type Marker = {
  id: string;
  local: THREE.Vector3;
  group: THREE.Group;
  star: THREE.Sprite;
  ring: THREE.Mesh;
  hit: THREE.Mesh;
  label: CSS2DObject;
  labelEl: HTMLDivElement;
  phase: number;
  reveal: number;
  ignite: number;
};

type ArcPulse = {
  points: THREE.Vector3[];
  mesh: THREE.Mesh;
  offset: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function makeStarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建星标画布');
  const glow = ctx.createRadialGradient(64, 64, 1, 64, 64, 18);
  glow.addColorStop(0, 'rgba(255, 250, 238, 0.85)');
  glow.addColorStop(0.55, 'rgba(240, 205, 140, 0.16)');
  glow.addColorStop(1, 'rgba(232, 189, 112, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const radius = i % 2 === 0 ? 22 : 8;
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff6df';
  ctx.shadowColor = 'rgba(240, 205, 140, 0.7)';
  ctx.shadowBlur = 2;
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeSoftTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法创建光点画布');
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255, 255, 255, 1)');
  glow.addColorStop(0.3, 'rgba(255, 255, 255, 0.45)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function atmosphereMaterial(power: number, intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPower: { value: power },
      uIntensity: { value: intensity },
      uColor: { value: new THREE.Color('#6fa8ff') },
      uColorB: { value: new THREE.Color('#e8c582') },
    },
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPosW = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform float uPower;
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uColorB;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 normal = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float edge = 1.0 - abs(dot(normal, viewDir));
        float fresnel = pow(edge, uPower);
        vec3 tint = mix(uColor, uColorB, smoothstep(0.55, 1.0, edge) * 0.55);
        gl_FragColor = vec4(tint, fresnel * uIntensity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

function landMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uBoost: { value: 1 },
      uPixelRatio: { value: 1 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSeed;
      uniform float uTime;
      uniform float uBoost;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vec3 viewDir = normalize(cameraPosition - world.xyz);
        float facing = dot(normalize(world.xyz), viewDir);
        vAlpha = smoothstep(-0.02, 0.22, facing);
        float twinkle = 0.72 + 0.28 * sin(uTime * 1.7 + aSeed * 18.0);
        vec4 mv = viewMatrix * world;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (2.1 + aSeed * 2.4) * twinkle * uBoost * uPixelRatio * (2.4 / max(0.35, -mv.z));
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float d = length(uv);
        if (d > 0.5 || vAlpha < 0.02) discard;
        float glow = smoothstep(0.5, 0.08, d);
        gl_FragColor = vec4(vColor, glow * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function nebulaMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec3 vPos;
      void main() {
        vec3 p = normalize(vPos);
        float n1 = sin(p.x * 3.2 + uTime * 0.03) * cos(p.y * 2.4);
        float n2 = sin(p.z * 2.6 - p.x * 1.7 + 1.4);
        float mist = smoothstep(-0.2, 0.85, n1 * 0.55 + n2 * 0.45);
        vec3 deep = vec3(0.016, 0.027, 0.067);
        vec3 midnight = vec3(0.035, 0.067, 0.141);
        vec3 haze = vec3(0.075, 0.125, 0.235);
        vec3 color = mix(deep, midnight, 0.5 + p.y * 0.35);
        color = mix(color, haze, mist * 0.22);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}


function earthMaterial(textures: {
  day: THREE.Texture;
  night: THREE.Texture;
  water: THREE.Texture;
  topology: THREE.Texture;
}): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uDay: { value: textures.day },
      uNight: { value: textures.night },
      uWater: { value: textures.water },
      uTopo: { value: textures.topology },
      uTexel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPosW = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform sampler2D uDay;
      uniform sampler2D uNight;
      uniform sampler2D uWater;
      uniform sampler2D uTopo;
      uniform vec2 uTexel;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;

      void main() {
        vec3 normal = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float ndv = max(dot(normal, viewDir), 0.0);

        vec3 day = texture2D(uDay, vUv).rgb;
        vec3 night = texture2D(uNight, vUv).rgb;
        float ocean = texture2D(uWater, vUv).r; // 1 = water, 0 = land

        float hL = texture2D(uTopo, vUv - vec2(uTexel.x, 0.0)).r;
        float hR = texture2D(uTopo, vUv + vec2(uTexel.x, 0.0)).r;
        float hD = texture2D(uTopo, vUv - vec2(0.0, uTexel.y)).r;
        float hU = texture2D(uTopo, vUv + vec2(0.0, uTexel.y)).r;
        float relief = clamp(((hR - hL) * 0.9 + (hU - hD) * 0.7) * (1.0 - ocean) * 2.2, -0.28, 0.28);

        float lum = dot(day, vec3(0.299, 0.587, 0.114));

        vec3 land = mix(day, vec3(lum), 0.12) * 1.14 + relief;
        land = mix(land, land * vec3(1.06, 1.0, 0.9), 0.35);

        float depthTone = clamp(lum * 2.4, 0.0, 1.0);
        vec3 sea = mix(vec3(0.012, 0.034, 0.082), vec3(0.035, 0.105, 0.215), depthTone);
        sea = mix(sea, day * vec3(0.35, 0.55, 0.8), smoothstep(0.12, 0.45, lum) * 0.45);

        vec3 color = mix(land, sea, smoothstep(0.35, 0.65, ocean));

        vec3 lightDir = normalize(vec3(-0.45, 0.55, 0.75));
        float diff = max(dot(normal, lightDir), 0.0);
        color *= 0.7 + 0.38 * diff;

        float nightSide = smoothstep(0.25, -0.25, dot(normal, lightDir));
        float lights = max(max(night.r, night.g), night.b);
        color += vec3(1.0, 0.84, 0.55) * lights * (0.35 + 0.65 * nightSide) * (1.0 - ocean) * 0.9;

        vec3 halfDir = normalize(lightDir + viewDir);
        float spec = pow(max(dot(normal, halfDir), 0.0), 64.0) * ocean;
        color += vec3(0.85, 0.9, 1.0) * spec * 0.35;

        float fresnel = pow(1.0 - ndv, 3.0);
        color *= 1.0 - fresnel * 0.35;
        color += vec3(0.36, 0.52, 0.82) * fresnel * 0.22;

        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
      }
    `,
  });
}

function cloudMaterial(map: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vUv = uv;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 world = modelMatrix * vec4(position, 1.0);
        vPosW = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        float c = texture2D(uMap, vUv).r;
        vec3 normal = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float facing = smoothstep(0.0, 0.35, dot(normal, viewDir));
        gl_FragColor = vec4(vec3(0.96, 0.97, 1.0), c * 0.34 * facing);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });
}

export function createGlobe(host: HTMLElement, options: GlobeOptions): GlobeHandle {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 0.22, 3.6);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor('#040711', 1);
  renderer.domElement.className = 'globe-canvas';
  host.appendChild(renderer.domElement);

  const labelRenderer = new CSS2DRenderer();
  labelRenderer.domElement.className = 'globe-labels';
  host.appendChild(labelRenderer.domElement);

  const globe = new THREE.Group();
  globe.position.y = -0.06;
  scene.add(globe);

  const nebula = new THREE.Mesh(new THREE.SphereGeometry(36, 32, 32), nebulaMaterial());
  scene.add(nebula);

  const starTexture = makeSoftTexture();
  const starPositions: number[] = [];
  const starColors: number[] = [];
  for (let i = 0; i < 780; i += 1) {
    const radius = 10 + Math.random() * 22;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    starPositions.push(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta),
    );
    const warm = Math.random();
    if (warm < 0.45) starColors.push(1.0, 0.965, 0.898);
    else starColors.push(0.788, 0.863, 1.0);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      size: 0.034,
      map: starTexture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    }),
  );
  scene.add(stars);

  const bokehPositions: number[] = [];
  for (let i = 0; i < 36; i += 1) {
    const radius = 7 + Math.random() * 8;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1);
    bokehPositions.push(
      radius * Math.sin(phi) * Math.cos(theta),
      radius * Math.cos(phi),
      radius * Math.sin(phi) * Math.sin(theta),
    );
  }
  const bokehGeometry = new THREE.BufferGeometry();
  bokehGeometry.setAttribute('position', new THREE.Float32BufferAttribute(bokehPositions, 3));
  const bokeh = new THREE.Points(
    bokehGeometry,
    new THREE.PointsMaterial({
      size: 0.28,
      map: starTexture,
      color: '#c9dcff',
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(bokeh);

  const textureLoader = new THREE.TextureLoader();
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const loadTex = (path: string, srgb: boolean) => {
    const texture = textureLoader.load(publicUrl(path));
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    texture.anisotropy = Math.min(8, maxAniso);
    texture.wrapS = THREE.RepeatWrapping;
    return texture;
  };
  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS, 128, 96),
    earthMaterial({
      day: loadTex('textures/earth-day-4k.jpg', true),
      night: loadTex('textures/earth-night-4k.jpg', true),
      water: loadTex('textures/earth-water-2k.png', false),
      topology: loadTex('textures/earth-topology-2k.png', false),
    }),
  );
  globe.add(earth);
  const ocean = earth;

  const clouds = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_RADIUS * 1.014, 96, 72),
    cloudMaterial(loadTex('textures/earth-clouds-2k.jpg', false)),
  );
  globe.add(clouds);

  const borderRoot = new THREE.Group();
  globe.add(borderRoot);
  fetch(publicUrl('geo/borders-50m.json'))
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('borders'))))
    .then((lines: Array<Array<[number, number]>>) => {
      if (disposed) return;
      const positions: number[] = [];
      lines.forEach((line) => {
        for (let i = 0; i < line.length - 1; i += 1) {
          const a = latLngToVector3(line[i][1], line[i][0], EARTH_RADIUS * 1.0035);
          const b = latLngToVector3(line[i + 1][1], line[i + 1][0], EARTH_RADIUS * 1.0035);
          positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      const material = new THREE.LineBasicMaterial({
        color: '#f6dfae',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      });
      borderRoot.add(new THREE.LineSegments(geometry, material));
    })
    .catch(() => undefined);

  const landPositions: number[] = [];
  const landColors: number[] = [];
  const landSeeds: number[] = [];
  const rose = new THREE.Color('#d8a85a');
  const champagne = new THREE.Color('#f3d59b');
  const blush = new THREE.Color('#fff3d6');
  options.landPoints.forEach(([lat, lng], index) => {
    const point = latLngToVector3(lat, lng, EARTH_RADIUS * 1.012);
    landPositions.push(point.x, point.y, point.z);
    const mix = (Math.sin(index * 12.9898) * 43758.5453) % 1;
    const color = rose.clone().lerp(index % 7 === 0 ? blush : champagne, Math.abs(mix));
    landColors.push(color.r, color.g, color.b);
    landSeeds.push(Math.abs(mix));
  });
  const landGeometry = new THREE.BufferGeometry();
  landGeometry.setAttribute('position', new THREE.Float32BufferAttribute(landPositions, 3));
  landGeometry.setAttribute('aColor', new THREE.Float32BufferAttribute(landColors, 3));
  landGeometry.setAttribute('aSeed', new THREE.Float32BufferAttribute(landSeeds, 1));
  const land = new THREE.Points(landGeometry, landMaterial());
  land.visible = false;
  globe.add(land);

  const sparklePositions: number[] = [];
  for (let i = 0; i < 140; i += 1) {
    const point = latLngToVector3((Math.random() - 0.5) * 140, Math.random() * 360 - 180, 1.18 + Math.random() * 0.28);
    sparklePositions.push(point.x, point.y, point.z);
  }
  const sparkleGeometry = new THREE.BufferGeometry();
  sparkleGeometry.setAttribute('position', new THREE.Float32BufferAttribute(sparklePositions, 3));
  const sparkles = new THREE.Points(
    sparkleGeometry,
    new THREE.PointsMaterial({
      size: 0.035,
      map: starTexture,
      color: '#e8d3a4',
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  globe.add(sparkles);

  const graticule = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({
    color: '#a9c4ee',
    transparent: true,
    opacity: 0.11,
    depthWrite: false,
  });
  for (let lat = -60; lat <= 60; lat += 20) {
    const pts: THREE.Vector3[] = [];
    for (let lng = -180; lng <= 180; lng += 4) pts.push(latLngToVector3(lat, lng, 1.006));
    graticule.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMaterial));
  }
  for (let lng = -180; lng < 180; lng += 20) {
    const pts: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 4) pts.push(latLngToVector3(lat, lng, 1.006));
    graticule.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMaterial));
  }
  globe.add(graticule);

  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 64), atmosphereMaterial(3.4, 0.62));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.08, 64, 64), atmosphereMaterial(2.6, 0.16));
  halo.material.side = THREE.FrontSide;
  globe.add(atmosphere);
  globe.add(halo);

  const markerRoot = new THREE.Group();
  const arcRoot = new THREE.Group();
  globe.add(markerRoot);
  globe.add(arcRoot);

  const starMap = makeStarTexture();
  let memories: Memory[] = [];
  let markers: Marker[] = [];
  let pulses: ArcPulse[] = [];
  let highlightedId: string | null = null;

  const cameraDirection = () => camera.position.clone().sub(globe.position).normalize();
  const homeQuaternion = facingQuaternion(latLngToVector3(24, 72, 1), cameraDirection());
  globe.quaternion.copy(homeQuaternion);

  function fitDistance(): number {
    // Fit the globe (incl. atmosphere ~1.16) to the narrower screen dimension, so on portrait
    // phones it stays a perfect circle with breathing room left and right.
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const fitFov = Math.min(vFov, hFov);
    // Smaller margin = closer camera = larger globe. Mobile: globe spans ~94% of the viewport width.
    const margin = aspect < 1 ? 1.06 : 1.16;
    return THREE.MathUtils.clamp(margin / Math.tan(fitFov / 2), 2.4, 9.5);
  }

  let fittedRadius = 3.6;
  let appliedViewShift = 0;
  let radius = fittedRadius;
  let targetRadius = fittedRadius;
  let flyTarget: THREE.Quaternion | null = null;
  let flightResolve: (() => void) | null = null;
  let palmZoom = false;
  let dragging = false;
  let pointerMoved = false;
  let lastPointer = { x: 0, y: 0 };
  let pinchDistance = 0;
  let lastInteract = performance.now();
  let disposed = false;
  let frame = 0;
  let labelsHidden = false;

  let revealPending = false;
  let arcsReveal = 1;
  let revealResolve: (() => void) | null = null;
  const streamRoot = new THREE.Group();
  globe.add(streamRoot);

  type Stream = {
    markerId: string;
    curve: THREE.QuadraticBezierCurve3;
    head: THREE.Sprite;
    trail: Line2;
    glow: Line2;
    trailPositions: Float32Array;
    delay: number;
    duration: number;
    ignited: boolean;
  };
  let streams: Stream[] = [];
  let streamClock = -1;
  const TRAIL_POINTS = 28;

  // ---- focus / city mode state
  let focusEnabled = true;
  let focusId: string | null = null;
  let focusCandidate: string | null = null;
  let focusCandidateSince = 0;
  let cityId: string | null = null;
  let photoIndex = 0;
  let lastFocusFilamentAt = 0;
  let centerCountry: string | null = null;
  let countryFocusMemory: string | null = null;
  let inertiaYaw = 0;
  let inertiaPitch = 0;
  let lastGestureRotateAt = 0;
  let exploreCountry: string | null = null;
  let rotateZoomUntil = 0;
  let idleSpinSuppressed = false;
  let snapPending = false;
  let settledPhotoId: string | null = null;
  let snapFlight = false;
  let centerLockDrift = 0;

  type Filament = {
    curve: THREE.Curve<THREE.Vector3>;
    core: Line2;
    halo: Line2;
    head: THREE.Sprite;
    dust: THREE.Points;
    dustSeeds: Float32Array;
    positions: Float32Array;
    start: number;
    duration: number;
    hold: number;
    targetId: string | null;
    landed: boolean;
    revealOnLand: boolean;
    delay: number;
  };
  let filaments: Filament[] = [];
  const FILAMENT_POINTS = 48;
  const DUST_COUNT = 26;
  const filamentRoot = new THREE.Group();
  globe.add(filamentRoot);

  const outlineRoot = new THREE.Group();
  globe.add(outlineRoot);
  // outlines of every region that has photos, always visible in overview so footprints can be found while rotating
  const photoOutlineRoot = new THREE.Group();
  globe.add(photoOutlineRoot);
  let photoOutlineLines: Array<{ line: Line2; country: string; base: number; glow: boolean }> = [];
  let photoOutlineCountries: string[] = [];
  let outlineLines: Line2[] = [];
  let outlineTarget = 0;
  let outlineOpacity = 0;
  let outlineCountryFor: string | null = null;
  type CountryRings = Record<string, Array<Array<Array<[number, number]>>>>;
  let countryRings: CountryRings | null = null;
  fetch(publicUrl('geo/countries-50m-rings.json'))
    .then((response) => (response.ok ? response.json() : Promise.reject(new Error('countries'))))
    .then((data: CountryRings) => {
      countryRings = data;
      rebuildPhotoOutlines();
      if (focusId) showOutlineFor(focusId);
    })
    .catch(() => undefined);

  const haloRing = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.036, 64),
    new THREE.MeshBasicMaterial({
      color: '#f6dca0',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  haloRing.visible = false;
  globe.add(haloRing);
  const haloRing2 = haloRing.clone();
  haloRing2.material = (haloRing.material as THREE.MeshBasicMaterial).clone();
  globe.add(haloRing2);

  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.03, 0.034, 64),
    new THREE.MeshBasicMaterial({
      color: '#ffe9b8',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  ripple.visible = false;
  globe.add(ripple);
  let rippleClock = -1;

  // floating photo frames (children of globe so they stay anchored above the city)
  const photoRoot = new THREE.Group();
  globe.add(photoRoot);
  type PhotoFrame = {
    group: THREE.Group;
    holder: THREE.Group;
    image: THREE.Mesh;
    border: THREE.Mesh;
    glow: THREE.Sprite;
    badge: THREE.Sprite | null;
    index: number;
    aspect: number;
    loaded: boolean;
  };
  let photoFrames: PhotoFrame[] = [];
  let photoReveal = 0;
  const textureLoaderPhotos = new THREE.TextureLoader();

  function makeFrameGeometry(width: number, height: number, radius: number): THREE.ShapeGeometry {
    const shape = new THREE.Shape();
    const x = -width / 2;
    const y = -height / 2;
    shape.moveTo(x + radius, y);
    shape.lineTo(x + width - radius, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + radius);
    shape.lineTo(x + width, y + height - radius);
    shape.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    shape.lineTo(x + radius, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - radius);
    shape.lineTo(x, y + radius);
    shape.quadraticCurveTo(x, y, x + radius, y);
    const geometry = new THREE.ShapeGeometry(shape, 8);
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < pos.count; i += 1) {
      uv.setXY(i, (pos.getX(i) - x) / width, (pos.getY(i) - y) / height);
    }
    return geometry;
  }

  function makePlayBadge(): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.beginPath();
      ctx.arc(32, 32, 22, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8, 12, 24, 0.62)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(240, 201, 125, 0.9)';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(26, 21);
      ctx.lineTo(45, 32);
      ctx.lineTo(26, 43);
      ctx.closePath();
      ctx.fillStyle = '#fff3d6';
      ctx.fill();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  }

  let photoBuildToken = 0;
  let outgoingFrames: PhotoFrame[] = [];
  let incomingFrames: PhotoFrame[] = [];

  function disposeFrameList(frames: PhotoFrame[]) {
    frames.forEach((frame) => {
      frame.group.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | undefined;
        if (material) {
          const map = (material as THREE.MeshBasicMaterial).map;
          if (map) map.dispose();
          material.dispose();
        }
      });
      photoRoot.remove(frame.group);
    });
  }

  function clearPhotos() {
    photoBuildToken += 1;
    disposeFrameList(photoFrames);
    disposeFrameList(outgoingFrames);
    disposeFrameList(incomingFrames);
    photoFrames = [];
    outgoingFrames = [];
    incomingFrames = [];
  }

  function buildPhotos(memory: Memory) {
    const token = ++photoBuildToken;
    const keepPrevious = photoFrames.length > 0 && photoReveal > 0.35;
    if (outgoingFrames.length > 0 && outgoingFrames !== photoFrames) {
      disposeFrameList(outgoingFrames);
      outgoingFrames = [];
    }
    if (incomingFrames.length > 0) {
      disposeFrameList(incomingFrames);
      incomingFrames = [];
    }
    if (keepPrevious) {
      outgoingFrames = photoFrames;
      // Dim outgoing immediately so a slow load cannot leave the previous city looking active.
      outgoingFrames.forEach((frame) => {
        const imgMat = frame.image.material as THREE.MeshBasicMaterial;
        const borderMat = frame.border.material as THREE.MeshBasicMaterial;
        imgMat.opacity = Math.min(imgMat.opacity, 0.35);
        borderMat.opacity = Math.min(borderMat.opacity, 0.35);
        if (frame.glow.material) (frame.glow.material as THREE.SpriteMaterial).opacity = 0;
      });
      photoFrames = outgoingFrames;
    } else {
      disposeFrameList(photoFrames);
      photoFrames = [];
    }
    const created: PhotoFrame[] = [];
    const media = memory.media.length > 0 ? memory.media : [];
    media.forEach((item, index) => {
      const group = new THREE.Group();
      const holder = new THREE.Group();
      group.add(holder);
      const border = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: '#caa86a', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }),
      );
      const image = new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1),
        new THREE.MeshBasicMaterial({ color: '#1a2236', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
      );
      image.position.z = 0.001;
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: starTexture,
          color: '#f0c97d',
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      glow.position.z = -0.01;
      holder.add(glow, border, image);
      let badge: THREE.Sprite | null = null;
      if (item.type === 'video') {
        badge = makePlayBadge();
        badge.position.z = 0.003;
        holder.add(badge);
      }
      group.userData.photoIndex = index;
      image.userData.photoIndex = index;
      border.userData.photoIndex = index;
      photoRoot.add(group);
      const frame: PhotoFrame = { group, holder, image, border, glow, badge, index, aspect: 4 / 3, loaded: false };
      created.push(frame);
      if (keepPrevious) group.visible = false;
      const src = item.type === 'video' ? item.poster ?? item.src : item.src;
      textureLoaderPhotos.load(src, (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        const img = texture.image as { width?: number; height?: number };
        if (img?.width && img?.height) frame.aspect = img.width / img.height;
        const material = image.material as THREE.MeshBasicMaterial;
        material.map = texture;
        material.color.set('#ffffff');
        frame.loaded = true;
        layoutFrame(frame);
        if (keepPrevious && token === photoBuildToken && created.every((item) => item.loaded)) {
          disposeFrameList(outgoingFrames);
          outgoingFrames = [];
          created.forEach((item) => {
            item.group.visible = true;
          });
          photoFrames = created;
          incomingFrames = [];
          photoReveal = 1;
        }
      });
      layoutFrame(frame);
    });
    if (!keepPrevious) {
      photoFrames = created;
      photoReveal = 0;
      return;
    }
    incomingFrames = created;
    if (created.length === 0 || created.every((item) => item.loaded)) {
      disposeFrameList(outgoingFrames);
      outgoingFrames = [];
      created.forEach((item) => {
        item.group.visible = true;
      });
      photoFrames = created;
      incomingFrames = [];
      photoReveal = 1;
    }
  }

  function layoutFrame(frame: PhotoFrame) {
    const aspect = THREE.MathUtils.clamp(frame.aspect, 0.62, 1.8);
    const h = aspect >= 1 ? 1 / aspect : 1;
    const w = aspect >= 1 ? 1 : aspect;
    frame.image.geometry.dispose();
    frame.image.geometry = makeFrameGeometry(w, h, 0.045);
    frame.border.geometry.dispose();
    frame.border.geometry = makeFrameGeometry(w + 0.028, h + 0.028, 0.055);
    frame.glow.scale.set(w * 1.9, h * 1.9, 1);
    frame.group.userData.w = w;
    frame.group.userData.h = h;
  }

  // ---- country outline
  function pointInRing(lng: number, lat: number, ring: Array<[number, number]>): boolean {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  const COUNTRY_EN: Record<string, string> = {
    中国: 'China', 日本: 'Japan', 法国: 'France', 冰岛: 'Iceland', 瑞士: 'Switzerland', 澳大利亚: 'Australia',
    希腊: 'Greece', 美国: 'United States of America', 英国: 'United Kingdom', 意大利: 'Italy', 印度尼西亚: 'Indonesia',
    捷克: 'Czechia', 新加坡: 'Singapore', 埃及: 'Egypt', 巴西: 'Brazil', 加拿大: 'Canada', 韩国: 'South Korea',
    泰国: 'Thailand', 西班牙: 'Spain', 德国: 'Germany', 新西兰: 'New Zealand', 马来西亚: 'Malaysia', 越南: 'Vietnam',
    土耳其: 'Turkey', 俄罗斯: 'Russia', 印度: 'India', 阿联酋: 'United Arab Emirates', 荷兰: 'Netherlands',
    葡萄牙: 'Portugal', 奥地利: 'Austria', 挪威: 'Norway', 瑞典: 'Sweden', 芬兰: 'Finland', 丹麦: 'Denmark',
    墨西哥: 'Mexico', 秘鲁: 'Peru', 阿根廷: 'Argentina', 南非: 'South Africa', 摩洛哥: 'Morocco', 菲律宾: 'Philippines',
    柬埔寨: 'Cambodia', 尼泊尔: 'Nepal', 马尔代夫: 'Maldives',
  };

  function findCountryPolygons(memory: Memory): Array<Array<Array<[number, number]>>> | null {
    if (!countryRings) return null;
    const english = COUNTRY_EN[memory.country.trim()];
    if (english && countryRings[english]) return countryRings[english];
    if (countryRings[memory.country.trim()]) return countryRings[memory.country.trim()];
    for (const polys of Object.values(countryRings)) {
      for (const poly of polys) {
        if (poly[0] && pointInRing(memory.lng, memory.lat, poly[0])) return polys;
      }
    }
    return null;
  }

  function clearOutline() {
    outlineLines.forEach((line) => {
      line.geometry.dispose();
      line.material.dispose();
      outlineRoot.remove(line);
    });
    outlineLines = [];
  }

  function showOutlineFor(id: string | null) {
    if (outlineCountryFor === id && outlineLines.length > 0) {
      outlineTarget = id ? 1 : 0;
      return;
    }
    outlineCountryFor = id;
    clearOutline();
    if (!id) {
      outlineTarget = 0;
      return;
    }
    const memory = memories.find((item) => item.id === id);
    if (!memory) return;
    const polys = findCountryPolygons(memory);
    if (!polys) {
      outlineTarget = 0;
      return;
    }
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    polys.forEach((poly) => {
      poly.forEach((ring) => {
        if (ring.length < 3) return;
        const positions: number[] = [];
        ring.forEach(([lng, lat]) => {
          const v = latLngToVector3(lat, lng, EARTH_RADIUS * 1.004);
          positions.push(v.x, v.y, v.z);
        });
        const first = latLngToVector3(ring[0][1], ring[0][0], EARTH_RADIUS * 1.004);
        positions.push(first.x, first.y, first.z);
        const make = (linewidth: number, opacity: number, color: string, order: number) => {
          const geometry = new LineGeometry();
          geometry.setPositions(positions);
          const material = new LineMaterial({
            color: new THREE.Color(color).getHex(),
            transparent: true,
            opacity,
            linewidth,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          material.resolution.set(width, height);
          const line = new Line2(geometry, material);
          line.frustumCulled = false;
          line.renderOrder = order;
          line.userData.baseOpacity = opacity;
          outlineRoot.add(line);
          outlineLines.push(line);
        };
        make(3.6, 0.42, '#f2cf86', 5);
        make(1.5, 0.95, '#fff1c9', 6);
      });
    });
    outlineTarget = 1;
  }

  // ---- filaments
  function clearFilaments() {
    filaments.forEach((f) => {
      [f.core, f.halo].forEach((line) => {
        line.geometry.dispose();
        line.material.dispose();
        filamentRoot.remove(line);
      });
      f.dust.geometry.dispose();
      (f.dust.material as THREE.Material).dispose();
      filamentRoot.remove(f.dust);
      (f.head.material as THREE.Material).dispose();
      filamentRoot.remove(f.head);
    });
    filaments = [];
  }

  function surfaceArc(from: THREE.Vector3, to: THREE.Vector3, lift: number): THREE.Curve<THREE.Vector3> {
    const a = from.clone().normalize();
    const b = to.clone().normalize();
    const omega = Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1));
    const sinOmega = Math.sin(omega);
    const points: THREE.Vector3[] = [];
    const segments = 40;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      let point: THREE.Vector3;
      if (sinOmega < 1e-5) point = a.clone();
      else point = a.clone().multiplyScalar(Math.sin((1 - t) * omega) / sinOmega).add(b.clone().multiplyScalar(Math.sin(t * omega) / sinOmega));
      const r = 1.008 + lift * Math.sin(Math.PI * t) * Math.min(1.2, 0.35 + omega);
      points.push(point.normalize().multiplyScalar(r));
    }
    return new THREE.CatmullRomCurve3(points);
  }

  function launchFilament(options: {
    curve: THREE.Curve<THREE.Vector3>;
    targetId: string | null;
    delay?: number;
    duration?: number;
    hold?: number;
    revealOnLand?: boolean;
  }) {
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    const positions = new Float32Array(FILAMENT_POINTS * 3);
    const colors = new Float32Array(FILAMENT_POINTS * 3);
    for (let i = 0; i < FILAMENT_POINTS; i += 1) {
      const fade = Math.pow(i / (FILAMENT_POINTS - 1), 2.2);
      colors[i * 3] = 1.0 * fade;
      colors[i * 3 + 1] = 0.9 * fade;
      colors[i * 3 + 2] = 0.66 * fade;
    }
    const makeLine = (linewidth: number, opacity: number, order: number) => {
      const geometry = new LineGeometry();
      geometry.setPositions(positions);
      geometry.setColors(colors);
      const material = new LineMaterial({
        vertexColors: true,
        transparent: true,
        opacity,
        linewidth,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      material.resolution.set(width, height);
      const line = new Line2(geometry, material);
      line.frustumCulled = false;
      line.renderOrder = order;
      line.visible = false;
      filamentRoot.add(line);
      return line;
    };
    const halo = makeLine(3.4, 0.3, 7);
    const core = makeLine(1.25, 1, 8);
    const head = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: starMap,
        color: '#fff4d8',
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    head.scale.setScalar(0.07);
    head.renderOrder = 10;
    head.visible = false;
    filamentRoot.add(head);
    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustSeeds = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i += 1) {
      dustSeeds[i * 3] = Math.random();
      dustSeeds[i * 3 + 1] = (Math.random() - 0.5) * 2;
      dustSeeds[i * 3 + 2] = (Math.random() - 0.5) * 2;
    }
    const dustGeometry = new THREE.BufferGeometry();
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
    const dust = new THREE.Points(
      dustGeometry,
      new THREE.PointsMaterial({
        size: 0.012,
        map: starTexture,
        color: '#ffe6ad',
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    dust.frustumCulled = false;
    dust.visible = false;
    filamentRoot.add(dust);
    filaments.push({
      curve: options.curve,
      core,
      halo,
      head,
      dust,
      dustSeeds,
      positions,
      start: clockTime,
      duration: options.duration ?? 1.25,
      hold: options.hold ?? 0.9,
      targetId: options.targetId,
      landed: false,
      revealOnLand: options.revealOnLand ?? false,
      delay: options.delay ?? 0,
    });
  }

  let clockTime = 0;
  let openingClock = -1;

  function triggerRipple(markerId: string | null) {
    if (!markerId) return;
    const marker = markers.find((item) => item.id === markerId);
    if (!marker) return;
    ripple.position.copy(marker.local.clone().normalize().multiplyScalar(1.008));
    ripple.lookAt(marker.local.clone().multiplyScalar(3));
    ripple.visible = true;
    rippleClock = 0;
    marker.ignite = 1;
  }

  function filamentToCity(fromId: string | null, toId: string) {
    const target = markers.find((item) => item.id === toId);
    if (!target) return;
    const fromMarker = fromId ? markers.find((item) => item.id === fromId) : null;
    let from: THREE.Vector3;
    if (fromMarker) {
      from = fromMarker.local.clone();
    } else {
      // start from a point on the ambient orbit, offset from the target
      const t = target.local.clone().normalize();
      const side = new THREE.Vector3(0, 1, 0).cross(t);
      if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
      from = t.clone().add(side.normalize().multiplyScalar(1.3)).add(new THREE.Vector3(0, 0.45, 0)).normalize();
    }
    // keep only the latest focus filament
    clearFilaments();
    launchFilament({ curve: surfaceArc(from, target.local, 0.22), targetId: toId, duration: 1.3, hold: 6.5 });
  }

  function updateFilaments(time: number, dt: number) {
    const survivors: Filament[] = [];
    filaments.forEach((f) => {
      const local = (time - f.start - f.delay) / f.duration;
      if (local < 0) {
        survivors.push(f);
        return;
      }
      const total = 1 + f.hold / f.duration + 0.6 / f.duration;
      if (local > total) {
        [f.core, f.halo].forEach((line) => {
          line.geometry.dispose();
          line.material.dispose();
          filamentRoot.remove(line);
        });
        f.dust.geometry.dispose();
        (f.dust.material as THREE.Material).dispose();
        filamentRoot.remove(f.dust);
        (f.head.material as THREE.Material).dispose();
        filamentRoot.remove(f.head);
        return;
      }
      survivors.push(f);
      const t = Math.min(1, local);
      const eased = 1 - Math.pow(1 - t, 2.4);
      // tail follows: after landing the tail catches up to the head and the filament fades
      const after = Math.max(0, local - 1 - f.hold / f.duration) / (0.6 / f.duration);
      const tail = Math.min(eased, after * eased);
      const fade = local <= 1 + f.hold / f.duration ? 1 : Math.max(0, 1 - after);
      for (let i = 0; i < FILAMENT_POINTS; i += 1) {
        const u = tail + (eased - tail) * (i / (FILAMENT_POINTS - 1));
        const point = f.curve.getPoint(THREE.MathUtils.clamp(u, 0, 1));
        f.positions[i * 3] = point.x;
        f.positions[i * 3 + 1] = point.y;
        f.positions[i * 3 + 2] = point.z;
      }
      f.core.geometry.setPositions(f.positions);
      f.halo.geometry.setPositions(f.positions);
      const visible = eased - tail > 0.004;
      f.core.visible = visible;
      f.halo.visible = visible;
      f.core.material.opacity = 0.95 * fade;
      f.halo.material.opacity = 0.16 * fade;

      const headPos = f.curve.getPoint(eased);
      f.head.position.copy(headPos);
      f.head.visible = t < 1;
      f.head.scale.setScalar(0.06 + 0.02 * Math.sin(time * 9));

      const dustAttr = f.dust.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < DUST_COUNT; i += 1) {
        const seed = f.dustSeeds[i * 3];
        const u = eased - seed * 0.36 - ((time * 0.05) % 0.04);
        const point = f.curve.getPoint(THREE.MathUtils.clamp(u, 0, 1));
        const n = point.clone().normalize();
        const side = new THREE.Vector3(0, 1, 0).cross(n).normalize();
        const up = n.clone().cross(side).normalize();
        const jitter = 0.006 + seed * 0.01;
        point.addScaledVector(side, f.dustSeeds[i * 3 + 1] * jitter).addScaledVector(up, f.dustSeeds[i * 3 + 2] * jitter);
        dustAttr.setXYZ(i, point.x, point.y, point.z);
      }
      dustAttr.needsUpdate = true;
      f.dust.visible = visible;
      (f.dust.material as THREE.PointsMaterial).opacity = 0.85 * fade;

      if (t >= 1 && !f.landed) {
        f.landed = true;
        triggerRipple(f.targetId);
        if (f.revealOnLand && f.targetId) {
          const marker = markers.find((item) => item.id === f.targetId);
          if (marker) marker.reveal = 1;
        }
      }
    });
    filaments = survivors;
    void dt;
  }

  function computeFocus(): string | null {
    let bestId: string | null = null;
    let best = -Infinity;
    const facingDir = cameraDirection();
    markers.forEach((marker) => {
      const world = marker.local.clone().applyQuaternion(globe.quaternion).normalize();
      // closeness to the front-center: angular alignment with camera direction
      const facing = world.dot(facingDir);
      if (facing > best) {
        best = facing;
        bestId = marker.id;
      }
    });
    return best > 0.2 ? bestId : null;
  }

  function setFocus(next: string | null, launch: boolean) {
    if (next === focusId) return;
    const previous = focusId;
    focusId = next;
    highlightedId = next;
    showOutlineFor(next);
    if (next && launch && !revealPending && performance.now() - lastFocusFilamentAt > 250) {
      lastFocusFilamentAt = performance.now();
      filamentToCity(previous, next);
    }
    options.onFocusChange?.(next);
  }

  function cityDistance(): number {
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    return aspect < 1 ? CITY_RADIUS * 1.08 : CITY_RADIUS;
  }

  function clearStreams() {
    const doomed = [...streamRoot.children];
    doomed.forEach((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const material = mesh.material as THREE.Material | undefined;
      if (material) material.dispose();
      streamRoot.remove(child);
    });
    streams = [];
    streamClock = -1;
  }

  function finishReveal() {
    revealPending = false;
    if (!cityId) snapPending = true;
    arcsReveal = 1;
    markers.forEach((marker) => {
      marker.reveal = 1;
    });
    clearStreams();
    openingClock = -1;
    if (revealResolve) {
      revealResolve();
      revealResolve = null;
    }
  }

  function clearGroup(group: THREE.Group) {
    const doomed = [...group.children];
    doomed.forEach((child) => {
      child.traverse((node) => {
        if (node instanceof CSS2DObject) node.element.remove();
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material;
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else if (material) material.dispose();
      });
      group.remove(child);
    });
  }

  function rebuildMarkers() {
    clearGroup(markerRoot);
    clearGroup(arcRoot);
    markers = [];
    pulses = [];

    const ordered = [...memories].sort((a, b) => a.year - b.year || a.date.localeCompare(b.date));
    ordered.forEach((memory, index) => {
      const local = latLngToVector3(memory.lat, memory.lng, 1.03);
      const group = new THREE.Group();
      const star = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: starMap,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      star.scale.setScalar(0.05);
      star.position.copy(local);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.016, 0.022, 40),
        new THREE.MeshBasicMaterial({
          color: '#e8bd70',
          transparent: true,
          opacity: 0.8,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      ring.position.copy(local);
      ring.lookAt(local.clone().multiplyScalar(2));

      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(0.04, 12, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.position.copy(local);
      hit.userData.memoryId = memory.id;

      const labelEl = document.createElement('div');
      labelEl.className = 'pin-label';
      labelEl.innerHTML = `<span class="pin-city"></span><span class="pin-year"></span>`;
      const cityEl = labelEl.querySelector('.pin-city');
      const yearEl = labelEl.querySelector('.pin-year');
      labelEl.dataset.memoryId = memory.id;
      labelEl.addEventListener('pointerup', (event) => {
        event.stopPropagation();
        if (revealPending || cityId) return;
        const near = nearbyMemories(event);
        if (near.length > 1 && options.onCluster) {
          options.onCluster(near.includes(memory.id) ? [memory.id, ...near.filter((id) => id !== memory.id)] : near);
          return;
        }
        options.onSelect(memory.id);
      });
      if (cityEl) cityEl.textContent = memory.city;
      if (yearEl) yearEl.textContent = memory.year ? String(memory.year) : '';
      const label = new CSS2DObject(labelEl);
      label.position.copy(local.clone().multiplyScalar(1.08));

      group.add(star, ring, hit, label);
      markerRoot.add(group);
      markers.push({ id: memory.id, local, group, star, ring, hit, label, labelEl, phase: index * 0.7, reveal: revealPending ? 0 : 1, ignite: 0 });
    });

    for (let i = 0; i < ordered.length - 1; i += 1) {
      const from = latLngToVector3(ordered[i].lat, ordered[i].lng, 1);
      const to = latLngToVector3(ordered[i + 1].lat, ordered[i + 1].lng, 1);
      const points = greatCirclePoints(from, to, 72, 1);
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      const positions: number[] = [];
      points.forEach((pt) => positions.push(pt.x, pt.y, pt.z));
      const makeRoute = (linewidth: number, opacity: number) => {
        const geometry = new LineGeometry();
        geometry.setPositions(positions);
        const material = new LineMaterial({
          color: new THREE.Color('#f0c97d').getHex(),
          transparent: true,
          opacity,
          linewidth,
          depthWrite: false,
          blending: THREE.NormalBlending,
        });
        material.resolution.set(width, height);
        const line = new Line2(geometry, material);
        line.frustumCulled = false;
        line.renderOrder = 2;
        line.userData.baseOpacity = opacity;
        return line;
      };
      // Normal blending keeps overlapping European legs from adding up into a white scribble.
      const tube = makeRoute(0.7, 0.28);
      arcRoot.add(tube);

      const glow = makeRoute(1.6, 0.05);
      arcRoot.add(glow);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.0024, 8, 8),
        new THREE.MeshBasicMaterial({
          color: '#fff6df',
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      arcRoot.add(pulse);
      pulses.push({ points, mesh: pulse, offset: i * 0.17 });
    }
  }

  function resolveFlight() {
    if (flightResolve) {
      flightResolve();
      flightResolve = null;
    }
  }

  function beginFlight(target: THREE.Quaternion, nextRadius: number): Promise<void> {
    resolveFlight();
    flyTarget = target;
    targetRadius = nextRadius;
    lastInteract = performance.now();
    return new Promise((resolve) => {
      flightResolve = resolve;
      window.setTimeout(() => {
        if (flightResolve === resolve) resolveFlight();
      }, 2600);
    });
  }

  function resize() {
    const rect = host.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || host.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.round(rect.height || host.clientHeight || window.innerHeight));
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const aspect = width / height;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    // Keep the CSS box locked to the container so the drawing buffer can never be stretched by layout.
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    labelRenderer.setSize(width, height);
    const landMat = land.material as THREE.ShaderMaterial;
    landMat.uniforms.uPixelRatio.value = pixelRatio;
    const nextFit = fitDistance();
    const ratio = fittedRadius > 0 ? targetRadius / fittedRadius : 1;
    const wasAtFit = Math.abs(targetRadius - fittedRadius) < 0.08;
    fittedRadius = nextFit;
    if (wasAtFit) {
      targetRadius = nextFit;
      radius = nextFit;
      camera.position.setLength(radius);
    } else {
      targetRadius = clamp(nextFit * ratio, MIN_RADIUS, MAX_RADIUS);
    }
  }

  const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  resizeObserver?.observe(host);
  const onWindowResize = () => resize();
  window.addEventListener('resize', onWindowResize);
  window.addEventListener('orientationchange', onWindowResize);
  window.visualViewport?.addEventListener('resize', onWindowResize);

  function pointerPosition(event: PointerEvent) {
    const rect = renderer.domElement.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
      y: -((event.clientY - rect.top) / rect.height) * 2 + 1,
    };
  }

  function pickPhoto(event: PointerEvent): number | null {
    if (photoFrames.length === 0 || photoReveal < 0.5) return null;
    const pointer = pointerPosition(event);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
    const hits = raycaster.intersectObjects(
      photoFrames.flatMap((frame) => [frame.image, frame.border]),
      false,
    );
    if (hits.length === 0) return null;
    return Number(hits[0].object.userData.photoIndex);
  }

  /** Front-facing pins (and visible labels) within tapping distance of the pointer. */
  function nearbyMemories(event: PointerEvent): string[] {
    const rect = renderer.domElement.getBoundingClientRect();
    const found: Array<{ id: string; d: number }> = [];
    const projectedPins = new Map<string, { x: number; y: number }>();
    for (const marker of markers) {
      if (marker.reveal <= 0 || !marker.star.visible) continue;
      const world = marker.local.clone().applyQuaternion(globe.quaternion).add(globe.position);
      const facing = world.clone().sub(globe.position).normalize().dot(cameraDirection());
      if (facing < 0.08) continue;
      const projected = world.clone().project(camera);
      const x = (projected.x * 0.5 + 0.5) * rect.width + rect.left;
      const y = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(event.clientX - x, event.clientY - y);
      if (d <= 28) found.push({ id: marker.id, d });
      projectedPins.set(marker.id, { x, y });
    }
    for (const marker of markers) {
      if (marker.reveal <= 0 || marker.labelEl.style.opacity === '0' || marker.labelEl.style.display === 'none') continue;
      const box = marker.labelEl.getBoundingClientRect();
      // Labels only count when the tap is actually on that label; use real distance so a
      // far label never sorts as the nearest pin.
      if (
        event.clientX >= box.left - 4 &&
        event.clientX <= box.right + 4 &&
        event.clientY >= box.top - 4 &&
        event.clientY <= box.bottom + 4 &&
        !found.some((item) => item.id === marker.id)
      ) {
        const cx = (box.left + box.right) / 2;
        const cy = (box.top + box.bottom) / 2;
        found.push({ id: marker.id, d: Math.hypot(event.clientX - cx, event.clientY - cy) });
      }
    }
    found.sort((a, b) => a.d - b.d);
    if (found.length === 0) return [];
    const nearest = found[0];
    const origin = projectedPins.get(nearest.id);
    // Chooser only when pins literally sit on top of each other on screen.
    const clustered = found.filter((item) => {
      if (item.id === nearest.id) return true;
      const point = projectedPins.get(item.id);
      if (!origin || !point) return item.d <= 8;
      return Math.hypot(point.x - origin.x, point.y - origin.y) <= 8;
    });
    return clustered.map((item) => item.id);
  }

  function pickMemory(event: PointerEvent): string | null {
    const pointer = pointerPosition(event);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
    const hits = raycaster.intersectObjects(
      markers.map((marker) => marker.hit),
      false,
    );
    const rect = renderer.domElement.getBoundingClientRect();
    let bestHit: { id: string; d: number } | null = null;
    for (const item of hits) {
      const world = item.object.getWorldPosition(new THREE.Vector3());
      const facing = world.clone().sub(globe.position).normalize().dot(cameraDirection());
      if (facing <= 0.05) continue;
      const projected = world.clone().project(camera);
      const x = (projected.x * 0.5 + 0.5) * rect.width + rect.left;
      const y = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(event.clientX - x, event.clientY - y);
      const id = String(item.object.userData.memoryId);
      if (!bestHit || d < bestHit.d) bestHit = { id, d };
    }
    if (bestHit && bestHit.d <= 28) return bestHit.id;

    // Labels are drawn by CSS2D, which centres them on a point slightly outside the pin.
    // On a phone the visible name can sit below the small hit sphere, so a tap on the
    // label or just beside the star should still open that memory.
    let bestLabel: { id: string; d: number } | null = null;
    for (const marker of markers) {
      if (marker.reveal <= 0 || marker.labelEl.style.opacity === '0') continue;
      const rect = marker.labelEl.getBoundingClientRect();
      const pad = 8;
      if (
        event.clientX < rect.left - pad ||
        event.clientX > rect.right + pad ||
        event.clientY < rect.top - pad ||
        event.clientY > rect.bottom + pad
      ) continue;
      const d = Math.hypot(event.clientX - (rect.left + rect.right) / 2, event.clientY - (rect.top + rect.bottom) / 2);
      if (!bestLabel || d < bestLabel.d) bestLabel = { id: marker.id, d };
    }
    if (bestLabel) return bestLabel.id;

    let best: { id: string; d: number } | null = null;
    for (const marker of markers) {
      if (marker.reveal <= 0 || !marker.star.visible) continue;
      const world = marker.local.clone().applyQuaternion(globe.quaternion).add(globe.position);
      const facing = world.clone().sub(globe.position).normalize().dot(cameraDirection());
      if (facing < 0.08) continue;
      const projected = world.clone().project(camera);
      const x = (projected.x * 0.5 + 0.5) * rect.width + rect.left;
      const y = (-projected.y * 0.5 + 0.5) * rect.height + rect.top;
      const d = Math.hypot(event.clientX - x, event.clientY - y);
      if (d <= 28 && (!best || d < best.d)) best = { id: marker.id, d };
    }
    return best ? best.id : null;
  }

  const activePointers = new Map<number, { x: number; y: number }>();

  function onPointerDown(event: PointerEvent) {
    renderer.domElement.setPointerCapture(event.pointerId);
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragging = true;
    pointerMoved = false;
    inertiaYaw = 0;
    inertiaPitch = 0;
    lastPointer = { x: event.clientX, y: event.clientY };
    if (activePointers.size === 2) {
      const points = [...activePointers.values()];
      pinchDistance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
    }
    lastInteract = performance.now();
    options.onInteract();
  }

  function onPointerMove(event: PointerEvent) {
    if (!activePointers.has(event.pointerId)) return;
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (activePointers.size === 2) {
      const points = [...activePointers.values()];
      const distance = Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
      if (pinchDistance > 0) {
        handleZoomScale(pinchDistance / Math.max(distance, 1));
      }
      pinchDistance = distance;
      pointerMoved = true;
      flyTarget = null;
      resolveFlight();
      return;
    }
    const dx = event.clientX - lastPointer.x;
    const dy = event.clientY - lastPointer.y;
    if (Math.hypot(dx, dy) > 3) pointerMoved = true;
    if (dragging && pointerMoved) {
      flyTarget = null;
      resolveFlight();
      clearCenterCountry();
      rotateInternal(-dx * 0.005, -dy * 0.0042);
    }
    lastPointer = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: PointerEvent) {
    activePointers.delete(event.pointerId);
    if (activePointers.size < 2) pinchDistance = 0;
    if (activePointers.size === 0) {
      dragging = false;
      if (pointerMoved && !cityId) snapPending = true;
      if (!pointerMoved) {
        const photo = cityId ? pickPhoto(event) : null;
        if (photo !== null && cityId) {
          photoIndex = photo;
          options.onPhotoTap?.(cityId, photo);
        } else {
          if (!revealPending) {
            if (cityId) {
              const id = pickMemory(event);
              if (id) options.onSelect(id);
            } else {
              const near = nearbyMemories(event);
              if (near.length > 1 && options.onCluster) options.onCluster(near);
              else if (near.length === 1) options.onSelect(near[0]);
              else {
                const id = pickMemory(event);
                if (id) options.onSelect(id);
              }
            }
          }
        }
      }
    }
    lastInteract = performance.now();
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    handleZoomDelta(event.deltaY);
    options.onInteract();
  }

  function handleZoomScale(factor: number) {
    if (revealPending) return;
    if (cityId) {
      const next = targetRadius * factor;
      if (next > cityDistance() * 1.45) {
        exitCityMode();
      } else {
        targetRadius = clamp(next, MIN_RADIUS, cityDistance() * 1.45);
      }
    } else {
      const next = clamp(targetRadius * factor, MIN_RADIUS, MAX_RADIUS);
      if (factor < 1 && next < fittedRadius * 0.62 && focusId) {
        enterCityMode(focusId);
      } else {
        targetRadius = next;
      }
    }
    lastInteract = performance.now();
  }

  function handleZoomDelta(deltaY: number) {
    handleZoomScale(Math.exp(deltaY * 0.0012));
  }

  function enterCityMode(id: string): Promise<void> {
    const memory = memories.find((item) => item.id === id);
    if (!memory) return Promise.resolve();
    const changed = cityId !== id;
    cityId = id;
    if (changed) {
      photoIndex = 0;
      buildPhotos(memory);
    }
    const alreadyFocused = focusId === id;
    setFocus(id, !alreadyFocused);
    if (alreadyFocused && changed) {
      lastFocusFilamentAt = performance.now();
      filamentToCity(null, id);
    }
    flyTarget = null;
    resolveFlight();
    const local = latLngToVector3(memory.lat, memory.lng, 1);
    options.onCityChange?.(id);
    return beginFlight(facingQuaternion(local, cameraDirection()), cityDistance());
  }

  function exitCityMode(): Promise<void> {
    if (!cityId) return Promise.resolve();
    cityId = null;
    exploreCountry = null;
    options.onCityChange?.(null);
    flyTarget = null;
    resolveFlight();
    targetRadius = fittedRadius;
    lastInteract = performance.now();
    snapPending = true;
    return Promise.resolve();
  }

  function vectorToLatLng(v: THREE.Vector3): { lat: number; lng: number } {
    const n = v.clone().normalize();
    const lat = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)));
    const theta = THREE.MathUtils.radToDeg(Math.atan2(n.z, -n.x));
    let lng = theta - 180;
    while (lng < -180) lng += 360;
    while (lng > 180) lng -= 360;
    return { lat, lng };
  }

  function countryAt(lng: number, lat: number): string | null {
    if (!countryRings) return null;
    for (const [name, polys] of Object.entries(countryRings)) {
      for (const poly of polys) {
        if (poly[0] && pointInRing(lng, lat, poly[0])) return name;
      }
    }
    return null;
  }

  function findCountryName(memory: Memory): string | null {
    if (!countryRings) return null;
    const english = COUNTRY_EN[memory.country.trim()];
    if (english && countryRings[english]) return english;
    if (countryRings[memory.country.trim()]) return memory.country.trim();
    for (const [name, polys] of Object.entries(countryRings)) {
      for (const poly of polys) {
        if (poly[0] && pointInRing(memory.lng, memory.lat, poly[0])) return name;
      }
    }
    return null;
  }

  function showOutlineForCountryName(name: string | null) {
    const key = name ? 'country:' + name : null;
    if (outlineCountryFor === key && outlineLines.length > 0) {
      outlineTarget = name ? 1 : 0;
      return;
    }
    outlineCountryFor = key;
    clearOutline();
    if (!name || !countryRings || !countryRings[name]) {
      outlineTarget = 0;
      return;
    }
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    countryRings[name].forEach((poly) => {
      poly.forEach((ring) => {
        if (ring.length < 3) return;
        const positions: number[] = [];
        ring.forEach(([lng, lat]) => {
          const v = latLngToVector3(lat, lng, EARTH_RADIUS * 1.004);
          positions.push(v.x, v.y, v.z);
        });
        const first = latLngToVector3(ring[0][1], ring[0][0], EARTH_RADIUS * 1.004);
        positions.push(first.x, first.y, first.z);
        const make = (linewidth: number, opacity: number, color: string, order: number) => {
          const geometry = new LineGeometry();
          geometry.setPositions(positions);
          const material = new LineMaterial({
            color: new THREE.Color(color).getHex(),
            transparent: true,
            opacity,
            linewidth,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          });
          material.resolution.set(width, height);
          const line = new Line2(geometry, material);
          line.frustumCulled = false;
          line.renderOrder = order;
          line.userData.baseOpacity = opacity;
          outlineRoot.add(line);
          outlineLines.push(line);
        };
        make(3.6, 0.42, '#f2cf86', 5);
        make(1.5, 0.95, '#fff1c9', 6);
      });
    });
    outlineTarget = 1;
  }

  function photoMemories(): Memory[] {
    return memories.filter((m) => m.media && m.media.length > 0);
  }

  function rebuildPhotoOutlines() {
    photoOutlineLines.forEach(({ line }) => {
      line.geometry.dispose();
      (line.material as THREE.Material).dispose();
      photoOutlineRoot.remove(line);
    });
    photoOutlineLines = [];
    photoOutlineCountries = [];
    if (!countryRings) return;
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    const countries: string[] = [];
    photoMemories().forEach((m) => {
      const name = findCountryName(m);
      if (name && !countries.includes(name)) countries.push(name);
    });
    photoOutlineCountries = countries;
    const ringSpan = (ring: Array<[number, number]>) => {
      let minLng = 180;
      let maxLng = -180;
      let minLat = 90;
      let maxLat = -90;
      ring.forEach(([lng, lat]) => {
        minLng = Math.min(minLng, lng);
        maxLng = Math.max(maxLng, lng);
        minLat = Math.min(minLat, lat);
        maxLat = Math.max(maxLat, lat);
      });
      return {
        span: Math.max(maxLng - minLng, maxLat - minLat),
        cx: (minLng + maxLng) / 2,
        cy: (minLat + maxLat) / 2,
      };
    };
    countries.forEach((name) => {
      const polys = (countryRings as CountryRings)[name] ?? [];
      let largest = 0;
      polys.forEach((poly) => {
        if (poly[0]) largest = Math.max(largest, ringSpan(poly[0]).span);
      });
      polys.forEach((poly) => {
        poly.forEach((ring) => {
          if (ring.length < 3) return;
          const info = ringSpan(ring);
          const canary = info.cx < -12 && info.cy < 31 && info.cy > 26;
          const main = info.span >= largest * 0.98;
          // Drop speck-sized islands that only read as boxes, but keep each country's main outline,
          // the Canary Islands (Tenerife) and islands large enough to read as a border.
          if (!main && !canary && info.span < 0.7) return;
          if (canary && info.span < 0.35) return;
          const positions: number[] = [];
          ring.forEach(([lng, lat]) => {
            const v = latLngToVector3(lat, lng, EARTH_RADIUS * 1.008);
            positions.push(v.x, v.y, v.z);
          });
          const first = latLngToVector3(ring[0][1], ring[0][0], EARTH_RADIUS * 1.008);
          positions.push(first.x, first.y, first.z);
          const geometry = new LineGeometry();
          geometry.setPositions(positions);
          const material = new LineMaterial({
            color: new THREE.Color('#ffe08a').getHex(),
            transparent: true,
            opacity: 1,
            linewidth: 1.7,
            depthWrite: false,
            depthTest: true,
            blending: THREE.NormalBlending,
          });
          material.resolution.set(width, height);
          const line = new Line2(geometry, material);
          line.frustumCulled = false;
          // Routes are lifted above the surface and use additive blending, so they paint over
          // country edges unless the photo borders are drawn afterwards.
          line.renderOrder = 20;
          photoOutlineRoot.add(line);
          photoOutlineLines.push({ line, country: name, base: 1, glow: false });
        });
      });
    });
  }

  function nearestPhotoMemory(): Memory | null {
    const list = photoMemories();
    if (list.length === 0) return null;
    const hit = screenCenterHit();
    let local: THREE.Vector3;
    if (hit) {
      local = hit.clone().sub(globe.position).applyQuaternion(globe.quaternion.clone().invert()).normalize();
    } else {
      local = cameraDirection().applyQuaternion(globe.quaternion.clone().invert()).normalize();
    }
    let best: Memory | null = null;
    let bestDot = -Infinity;
    list.forEach((m) => {
      const d = latLngToVector3(m.lat, m.lng, 1).normalize().dot(local);
      if (d > bestDot) {
        bestDot = d;
        best = m;
      }
    });
    return best;
  }

  /** Settle the overview on the nearest place that has photos. */
  function snapToNearestPhoto() {
    snapPending = false;
    if (cityId || revealPending || dragging) return;
    const memory = nearestPhotoMemory();
    if (!memory) return;
    settledPhotoId = memory.id;
    const country = findCountryName(memory);
    if (country) {
      centerCountry = country;
      countryFocusMemory = memory.id;
      centerLockQuat = null;
      // photo-region edges are already drawn thinly; a second focused outline stacks into a thick white band
      outlineTarget = 0;
      options.onCountryFocus?.(country);
    }
    if (focusId !== memory.id) {
      focusId = memory.id;
      options.onFocusChange?.(memory.id);
    }
    highlightedId = memory.id;
    const local = latLngToVector3(memory.lat, memory.lng, 1);
    const target = facingQuaternion(local, cameraDirection());
    inertiaYaw = 0;
    inertiaPitch = 0;
    if (globe.quaternion.angleTo(target) < 0.01) {
      globe.quaternion.copy(target);
      return;
    }
    snapFlight = true;
    void beginFlight(target, fittedRadius);
  }

  /** Point on the globe under the centre of the screen (accounts for the view offset). */
  function screenCenterHit(): THREE.Vector3 | null {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const sphere = new THREE.Sphere(globe.position.clone(), EARTH_RADIUS);
    const hit = new THREE.Vector3();
    const result = raycaster.ray.intersectSphere(sphere, hit);
    return result ? hit : null;
  }

  function filamentToPoint(target: THREE.Vector3) {
    const t = target.clone().normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(t);
    if (side.lengthSq() < 1e-5) side.set(1, 0, 0);
    const from = t.clone().add(side.normalize().multiplyScalar(1.3)).add(new THREE.Vector3(0, 0.45, 0)).normalize();
    clearFilaments();
    launchFilament({ curve: surfaceArc(from, t, 0.22), targetId: null, duration: 1.3, hold: 6.5 });
  }

  let centerLockQuat: THREE.Quaternion | null = null;

  function focusCenterCountry(): string | null {
    if (revealPending || cityId) return centerCountry;
    // still-refresh: globe has not moved since the lock -> keep the current country, no re-trigger
    if (centerCountry && centerLockQuat && globe.quaternion.angleTo(centerLockQuat) < 0.002) {
      return centerCountry;
    }
    const hit = screenCenterHit();
    if (!hit) return null;
    const local = hit.clone().sub(globe.position).applyQuaternion(globe.quaternion.clone().invert()).normalize();
    const { lat, lng } = vectorToLatLng(local);
    let country = countryAt(lng, lat);
    let memory: Memory | null = null;
    if (country) {
      const inCountry = memories.filter((m) => findCountryName(m) === country);
      if (inCountry.length > 0) {
        memory = inCountry.reduce((best, m) => {
          const d = latLngToVector3(m.lat, m.lng, 1).distanceTo(local);
          const bd = latLngToVector3(best.lat, best.lng, 1).distanceTo(local);
          return d < bd ? m : best;
        }, inCountry[0]);
      }
    }
    if (!country) {
      // tiny / island countries or coastal point: snap to the nearest country border within ~3.5 degrees
      country = nearestCountryTo(local, THREE.MathUtils.degToRad(3.5));
    }
    if (!country && !memory) {
      // over ocean: snap to the nearest memory if reasonably close
      const facing = markers
        .map((marker) => ({ marker, d: marker.local.clone().normalize().distanceTo(local) }))
        .sort((a, b) => a.d - b.d)[0];
      if (facing && facing.d < 0.35) {
        memory = memories.find((m) => m.id === facing.marker.id) ?? null;
        if (memory) country = findCountryName(memory);
      }
    }
    centerCountry = country;
    centerLockQuat = country ? globe.quaternion.clone() : null;
    centerLockDrift = 0;
    countryFocusMemory = memory ? memory.id : null;
    if (memory) {
      if (focusId !== memory.id) {
        focusId = memory.id;
        options.onFocusChange?.(memory.id);
      }
      highlightedId = memory.id;
    } else {
      highlightedId = null;
    }
    showOutlineForCountryName(country);
    if (country) {
      lastFocusFilamentAt = performance.now();
      if (memory) filamentToCity(null, memory.id);
      else filamentToPoint(local);
    }
    options.onCountryFocus?.(country);
    lastInteract = performance.now();
    return country;
  }

  function clearCenterCountry() {
    if (centerCountry) options.onCountryFocus?.(null);
    centerCountry = null;
    countryFocusMemory = null;
  }

  function countryCentroid(name: string): { local: THREE.Vector3; angularRadius: number } | null {
    if (!countryRings || !countryRings[name]) return null;
    const polys = countryRings[name];
    // largest ring by point count ~ mainland
    let best: Array<[number, number]> | null = null;
    polys.forEach((poly) => {
      if (poly[0] && (!best || poly[0].length > best.length)) best = poly[0];
    });
    if (!best) return null;
    const ring = best as Array<[number, number]>;
    const sum = new THREE.Vector3();
    ring.forEach(([lng, lat]) => sum.add(latLngToVector3(lat, lng, 1)));
    if (sum.lengthSq() < 1e-8) sum.copy(latLngToVector3(ring[0][1], ring[0][0], 1));
    const local = sum.normalize();
    let angularRadius = 0;
    ring.forEach(([lng, lat]) => {
      const a = Math.acos(THREE.MathUtils.clamp(latLngToVector3(lat, lng, 1).dot(local), -1, 1));
      angularRadius = Math.max(angularRadius, a);
    });
    return { local, angularRadius };
  }

  function nearestCountryTo(local: THREE.Vector3, maxAngle: number): string | null {
    if (!countryRings) return null;
    let bestName: string | null = null;
    let best = maxAngle;
    for (const [name, polys] of Object.entries(countryRings)) {
      for (const poly of polys) {
        const ring = poly[0];
        if (!ring) continue;
        const step = Math.max(1, Math.floor(ring.length / 80));
        for (let i = 0; i < ring.length; i += step) {
          const [lng, lat] = ring[i];
          const a = Math.acos(THREE.MathUtils.clamp(latLngToVector3(lat, lng, 1).dot(local), -1, 1));
          if (a < best) {
            best = a;
            bestName = name;
          }
        }
      }
    }
    return bestName;
  }

  function enterCountryMode(name: string): Promise<void> {
    const c = countryCentroid(name);
    if (!c) return Promise.resolve();
    cityId = 'country:' + name;
    exploreCountry = name;
    clearPhotos();
    highlightedId = null;
    showOutlineForCountryName(name);
    centerCountry = name;
    flyTarget = null;
    resolveFlight();
    // regional scale: closer for small countries, a bit farther for huge ones
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    const base = aspect < 1 ? 2.35 : 2.25;
    const dist = THREE.MathUtils.clamp(base + c.angularRadius * 1.6, 1.9, 3.4);
    options.onCityChange?.(cityId);
    return beginFlight(facingQuaternion(c.local, cameraDirection()), dist);
  }

  function rotateInternal(dx: number, dy: number) {
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dx);
    const pitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), dy);
    globe.quaternion.premultiply(yaw).premultiply(pitch).normalize();
    lastInteract = performance.now();
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  const clock = new THREE.Clock();


  function tick() {
    if (disposed) return;
    frame = window.requestAnimationFrame(tick);
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;

    if (palmZoom) targetRadius = Math.min(targetRadius, fittedRadius * 0.78);
    if (!cityId && !flyTarget) {
      // gentle pull-in while the user is actively rotating with a gesture, relax afterwards
      const rotating = performance.now() < rotateZoomUntil;
      const desired = fittedRadius * (rotating ? 0.89 : 1);
      if (Math.abs(targetRadius - desired) > 0.002 && (rotating || Math.abs(targetRadius - fittedRadius) < fittedRadius * 0.2)) {
        targetRadius += (desired - targetRadius) * (1 - Math.exp(-dt * 2.6));
      }
    }
    radius += (targetRadius - radius) * (1 - Math.exp(-dt * 4.2));
    camera.position.setLength(radius);
    camera.lookAt(globe.position);

    if (flyTarget) {
      globe.quaternion.slerp(flyTarget, 1 - Math.exp(-dt * 3.4));
      if (globe.quaternion.angleTo(flyTarget) < 0.012 && Math.abs(radius - targetRadius) < 0.03) {
        globe.quaternion.copy(flyTarget);
        flyTarget = null;
        snapFlight = false;
        resolveFlight();
      }
    } else if (!dragging && (inertiaYaw !== 0 || inertiaPitch !== 0) && performance.now() - lastGestureRotateAt > 60) {
      rotateInternal(inertiaYaw, inertiaPitch);
      const decay = Math.exp(-dt * 3.4);
      inertiaYaw *= decay;
      inertiaPitch *= decay;
      if (Math.abs(inertiaYaw) < 0.0004) inertiaYaw = 0;
      if (Math.abs(inertiaPitch) < 0.0004) inertiaPitch = 0;
    } else if (snapPending && !dragging && !revealPending && !cityId && inertiaYaw === 0 && inertiaPitch === 0) {
      snapToNearestPhoto();
    } else if (!dragging && !revealPending && !cityId && settledPhotoId === null && !snapFlight && performance.now() - lastInteract > 1200) {
      // initial overview (e.g. after the opening letter) should also rest on a photo place
      snapPending = true;
    } else if (!dragging && !revealPending && performance.now() - lastInteract > 4200 && !idleSpinSuppressed && settledPhotoId === null) {
      const idle = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.035);
      globe.quaternion.premultiply(idle);
    }

    const oceanMat = ocean.material as THREE.ShaderMaterial;
    if (oceanMat.uniforms.uTime) oceanMat.uniforms.uTime.value = time;
    const landMat = land.material as THREE.ShaderMaterial;
    landMat.uniforms.uTime.value = time;
    const boost = (palmZoom ? 1.55 : 1) * (camera.aspect < 1 ? 0.8 : 1);
    landMat.uniforms.uBoost.value += (boost - landMat.uniforms.uBoost.value) * (1 - Math.exp(-dt * 3));
    (sparkles.material as THREE.PointsMaterial).opacity += ((palmZoom ? 0.72 : 0.16) - (sparkles.material as THREE.PointsMaterial).opacity) * (1 - Math.exp(-dt * 3));
    (sparkles.material as THREE.PointsMaterial).size = palmZoom ? 0.055 : 0.032;
    (nebula.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
    stars.rotation.y += dt * 0.008;
    clouds.rotation.y += dt * 0.006;
    bokeh.rotation.y -= dt * 0.012;
    sparkles.rotation.y += dt * 0.05;

    const facingDir = cameraDirection();
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    const placed: Array<{ x: number; y: number }> = [];
    const ranked = [...markers].sort((a, b) => {
      if (a.id === highlightedId) return -1;
      if (b.id === highlightedId) return 1;
      const facingA = a.local.clone().applyQuaternion(globe.quaternion).normalize().dot(facingDir);
      const facingB = b.local.clone().applyQuaternion(globe.quaternion).normalize().dot(facingDir);
      return facingB - facingA;
    });
    const visibleLabels = new Set<string>();
    ranked.forEach((marker) => {
      const world = marker.local.clone().applyQuaternion(globe.quaternion).add(globe.position);
      const facing = world.clone().sub(globe.position).normalize().dot(facingDir);
      if (labelsHidden || facing < 0.16 || marker.reveal <= 0) return;
      const projected = world.clone().project(camera);
      const x = (projected.x * 0.5 + 0.5) * width;
      const y = (-projected.y * 0.5 + 0.5) * height;
      const crowded = placed.some((item) => Math.abs(item.x - x) < 108 && Math.abs(item.y - y) < 34);
      if (crowded && marker.id !== highlightedId) return;
      if (cityId && marker.id !== cityId) return;
      if (y > height - (width < 860 ? 150 : 96) || y < 70) return;
      placed.push({ x, y });
      visibleLabels.add(marker.id);
    });

    markers.forEach((marker) => {
      const world = marker.local.clone().applyQuaternion(globe.quaternion);
      const facing = world.normalize().dot(facingDir);
      const labelVisible = visibleLabels.has(marker.id);
      marker.labelEl.style.opacity = labelVisible ? '1' : '0';
      marker.labelEl.style.pointerEvents = labelVisible && !cityId ? 'auto' : 'none';
      const active = marker.id === highlightedId;
      const inCityOther = Boolean(cityId) && marker.id !== cityId;
      // City mode: only the focused pin keeps a tiny star. Neighbour pin glows were stacking
      // into a bright white tangle over the Alps / northern Italy.
      marker.star.visible = !inCityOther && facing > -0.05 && marker.reveal > 0;
      marker.ring.visible = !inCityOther && !cityId && facing > -0.02 && marker.reveal > 0;
      marker.ignite = Math.max(0, marker.ignite - dt * 1.1);
      const starMat = marker.star.material as THREE.SpriteMaterial;
      starMat.opacity = marker.reveal * (active ? 1 : 0.85);
      const pulse = 1 + Math.sin(time * 2.2 + marker.phase) * 0.06 + marker.ignite * 0.2;
      marker.star.scale.setScalar((active ? 0.06 : 0.045) * pulse);
      marker.ring.scale.setScalar(pulse * (active ? 0.5 : 0.38));
      const ringMat = marker.ring.material as THREE.MeshBasicMaterial;
      ringMat.opacity = (active ? 0.7 : 0.35) * (0.7 + 0.3 * Math.sin(time * 2.4 + marker.phase));
      marker.labelEl.classList.toggle('is-active', active);
    });

    if (streamClock >= 0) {
      streamClock += dt;
      let allDone = true;
      streams.forEach((stream) => {
        const local = (streamClock - stream.delay) / stream.duration;
        if (local < 1.25) allDone = false;
        if (local < 0) return;
        const t = Math.min(1, local);
        const eased = 1 - Math.pow(1 - t, 2.2);
        stream.head.visible = local < 1.12;
        stream.trail.visible = local < 1.25;
        const headPos = stream.curve.getPoint(eased);
        stream.head.position.copy(headPos);
        stream.head.scale.setScalar(0.2 + 0.08 * Math.sin(Math.min(1, t) * Math.PI));
        for (let i = 0; i < TRAIL_POINTS; i += 1) {
          const back = eased - (1 - i / (TRAIL_POINTS - 1)) * 0.34;
          const point = stream.curve.getPoint(Math.max(0, back));
          stream.trailPositions[i * 3] = point.x;
          stream.trailPositions[i * 3 + 1] = point.y;
          stream.trailPositions[i * 3 + 2] = point.z;
        }
        stream.trail.geometry.setPositions(stream.trailPositions);
        stream.glow.geometry.setPositions(stream.trailPositions);
        stream.glow.visible = stream.trail.visible;
        const fadeOut = local <= 1 ? 1 : Math.max(0, 1 - (local - 1) / 0.3);
        stream.trail.material.opacity = fadeOut;
        stream.glow.material.opacity = 0.38 * fadeOut;
        (stream.head.material as THREE.SpriteMaterial).opacity = local <= 1 ? 1 : Math.max(0, 1 - (local - 1) / 0.12);
        if (t >= 1 && !stream.ignited) {
          stream.ignited = true;
          const marker = markers.find((item) => item.id === stream.markerId);
          if (marker) {
            marker.reveal = 1;
            marker.ignite = 1;
          }
        }
      });
      const ignitedCount = markers.filter((marker) => marker.reveal >= 1).length;
      if (ignitedCount > 0) arcsReveal = Math.min(1, arcsReveal + dt * 0.9);
      if (allDone && streams.length > 0) finishReveal();
      if (streams.length === 0) finishReveal();
    }
    if (revealPending && streamClock < 0) arcsReveal = 0;
    arcRoot.visible = arcsReveal > 0.01;
    arcRoot.scale.setScalar(1);
    arcRoot.traverse((node) => {
      const mesh = node as THREE.Mesh;
      const material = mesh.material as THREE.Material | undefined;
      if (!material || Array.isArray(mesh.material)) return;
      const base = (material.userData.baseOpacity as number | undefined) ?? material.opacity;
      material.userData.baseOpacity = base;
      material.opacity = base * arcsReveal;
    });

    // dim the route threads while zoomed into a city so they never read as thick bars
    const routeDim = cityId ? 0.1 : THREE.MathUtils.clamp((targetRadius - 1.3) / 1.2, 0.45, 1);
    arcRoot.traverse((node) => {
      const line = node as Line2;
      if (line.isLine2 && line.userData.baseOpacity !== undefined) {
        line.material.opacity = (line.userData.baseOpacity as number) * routeDim * arcsReveal;
      }
    });

    clockTime = time;
    updateFilaments(time, dt);

    // opening reveal completion: all pins revealed
    if (openingClock >= 0) {
      openingClock += dt;
      const revealed = markers.filter((marker) => marker.reveal >= 1).length;
      if (revealed > 0) arcsReveal = Math.min(1, arcsReveal + dt * 0.9);
      if (markers.length > 0 && revealed === markers.length && filaments.length === 0) finishReveal();
    }
    // focus tracking while rotating (overview only)
    if (!revealPending && focusEnabled && !cityId && !centerCountry) {
      const candidate = computeFocus();
      if (candidate !== focusCandidate) {
        focusCandidate = candidate;
        focusCandidateSince = time;
      } else if (candidate !== focusId && time - focusCandidateSince > 0.22) {
        setFocus(candidate, true);
      }
    }

    // photo-region outlines: always visible in overview; the settled/focused country is brighter
    {
      const settledCountry = settledPhotoId ? findCountryName(memories.find((m) => m.id === settledPhotoId) as Memory) : null;
      const focusCountry = centerCountry ?? settledCountry;
      const overviewVisible = !revealPending;
      photoOutlineRoot.visible = overviewVisible && photoOutlineLines.length > 0;
      photoOutlineLines.forEach((item) => {
        const focused = focusCountry !== null && item.country === focusCountry;
        const dim = cityId ? 0.55 : 1;
        const target = (focused ? 1 : 0.78) * dim;
        (item.line.material as LineMaterial).opacity += (target - (item.line.material as LineMaterial).opacity) * (1 - Math.exp(-dt * 4));
        item.line.visible = overviewVisible;
      });
    }

    // outline fade + shimmer
    outlineOpacity += (outlineTarget - outlineOpacity) * (1 - Math.exp(-dt * 4));
    const shimmer = 0.86 + 0.14 * Math.sin(time * 2.6);
    outlineLines.forEach((line) => {
      line.material.opacity = (line.userData.baseOpacity as number) * outlineOpacity * shimmer;
      line.visible = outlineOpacity > 0.01;
    });
    outlineRoot.visible = outlineOpacity > 0.01;

    // city halo rings
    const haloMarker = focusId ? markers.find((item) => item.id === focusId) : null;
    if (haloMarker && haloMarker.reveal > 0 && !revealPending) {
      const base = haloMarker.local.clone().normalize();
      [haloRing, haloRing2].forEach((ring, index) => {
        ring.visible = true;
        ring.position.copy(base.clone().multiplyScalar(1.007));
        ring.lookAt(base.clone().multiplyScalar(3));
        const phase = (time * 0.55 + index * 0.5) % 1;
        // small, steady ring close to the star; the area highlight is the map outline instead
        const scale = (cityId ? 0.34 : 0.3) * (0.96 + phase * 0.08);
        ring.scale.setScalar(scale);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0;
      });
    } else {
      haloRing.visible = false;
      haloRing2.visible = false;
    }

    // landing ripple
    if (rippleClock >= 0) {
      rippleClock += dt;
      const k = rippleClock / 0.9;
      if (k >= 1) {
        rippleClock = -1;
        ripple.visible = false;
      } else {
        ripple.scale.setScalar(0.3 + k * 0.6);
        (ripple.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
      }
    }

    // floating photos above the city
    const photoTarget = cityId ? 1 : 0;
    photoReveal += (photoTarget - photoReveal) * (1 - Math.exp(-dt * 3.2));
    if (!cityId && photoReveal < 0.01 && photoFrames.length > 0) clearPhotos();
    if (photoFrames.length > 0) {
      const memory = memories.find((item) => item.id === (cityId ?? outlineCountryFor));
      const anchor = memory ? latLngToVector3(memory.lat, memory.lng, 1) : new THREE.Vector3(0, 1, 0);
      const normal = anchor.clone().normalize();
      // local tangent basis
      let east = new THREE.Vector3(0, 1, 0).cross(normal);
      if (east.lengthSq() < 1e-6) east = new THREE.Vector3(1, 0, 0);
      east.normalize();
      const north = normal.clone().cross(east).normalize();
      // orient basis so "right" follows screen horizontal: use camera orientation in globe local space
      const inv = globe.quaternion.clone().invert();
      const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
      const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
      const right = camRight.clone().sub(normal.clone().multiplyScalar(camRight.dot(normal))).normalize();
      const up = camUp.clone().sub(normal.clone().multiplyScalar(camUp.dot(normal)));
      up.sub(right.clone().multiplyScalar(up.dot(right))).normalize();
      void east;
      void north;
      const aspectView = camera.aspect > 0 ? camera.aspect : 1;
      const count = photoFrames.length;
      // Lay the photos out in a grid with gaps, sized so every photo fits on screen
      // without overlapping its neighbours (a single row squeezed them together on phones).
      const cityWorld = globe.localToWorld(normal.clone().multiplyScalar(1.2));
      const depth = Math.max(0.2, camera.position.distanceTo(cityWorld));
      const worldPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth) / Math.max(1, height);
      const portraitView = aspectView < 1;
      const cols = count <= 1 ? 1 : count === 2 ? 2 : portraitView ? (count === 3 ? 3 : 2) : Math.min(count, 4);
      const rows = Math.ceil(count / cols);
      const gapPx = 16;
      const dims = photoFrames.map((frame) => ({
        w: (Number(frame.group.userData.w) || 1) + 0.028,
        h: (Number(frame.group.userData.h) || 1) + 0.028,
      }));
      const rowCount = (r: number) => Math.min(cols, count - r * cols);
      const measure = (unit: number) => {
        const rowW: number[] = [];
        const rowH: number[] = [];
        for (let r = 0; r < rows; r += 1) {
          let rw = gapPx * (rowCount(r) - 1);
          let rh = 0;
          for (let c = 0; c < rowCount(r); c += 1) {
            rw += unit * dims[r * cols + c].w;
            rh = Math.max(rh, unit * dims[r * cols + c].h);
          }
          rowW.push(rw);
          rowH.push(rh);
        }
        return {
          rowW,
          rowH,
          gridW: Math.max(...rowW),
          gridH: rowH.reduce((sum, v) => sum + v, 0) + gapPx * (rows - 1),
        };
      };
      const topSafe = portraitView ? 150 : 120;
      const bottomSafe = portraitView ? 250 : 190;
      const availW = Math.max(120, width - 28);
      const availH = Math.max(120, height - topSafe - bottomSafe);
      let unit = portraitView ? (count <= 2 ? 176 : count === 3 ? 150 : 150) : 210;
      let grid = measure(unit);
      unit *= Math.min(1, availW / grid.gridW, availH / grid.gridH);
      grid = measure(unit);
      // vertical band: centre the grid in the free area between the title and the pin label
      const bandCentre = topSafe + availH / 2;
      photoFrames.forEach((frame, index) => {
        const r = Math.floor(index / cols);
        const c = index % cols;
        const d = dims[index];
        let xPx = -grid.rowW[r] / 2;
        for (let k = 0; k < c; k += 1) xPx += unit * dims[r * cols + k].w + gapPx;
        xPx += (unit * d.w) / 2;
        // distance of this row's centre above the bottom of the grid
        let fromBottom = 0;
        for (let rr = rows - 1; rr > r; rr -= 1) fromBottom += grid.rowH[rr] + gapPx;
        const rowCentreFromBottom = fromBottom + grid.rowH[r] / 2;
        // screen-up offset of the grid centre, then of this row (rows counted from the top)
        const centreUpPx = height / 2 - bandCentre;
        const rowUpPx = centreUpPx - grid.gridH / 2 + rowCentreFromBottom;
        const selected = index === photoIndex;
        const lift = 0.22 + (1 - photoReveal) * -0.06;
        const position = normal
          .clone()
          .multiplyScalar(1 + lift)
          .addScaledVector(right, xPx * worldPerPx)
          .addScaledVector(up, rowUpPx * worldPerPx);
        frame.group.position.copy(position);
        // billboard toward camera (in globe local space)
        frame.group.updateWorldMatrix(true, false);
        frame.holder.lookAt(camera.position);
        const size = unit * worldPerPx * (0.8 + 0.2 * photoReveal);
        frame.holder.scale.setScalar(size);
        const appear = THREE.MathUtils.clamp(photoReveal * 1.2 - index * 0.08, 0, 1);
        (frame.image.material as THREE.MeshBasicMaterial).opacity = frame.loaded ? appear : appear * 0.4;
        const borderMat = frame.border.material as THREE.MeshBasicMaterial;
        borderMat.opacity = appear * (selected ? 1 : 0.78);
        borderMat.color.set(selected ? '#ffe3a3' : '#b9965a');
        (frame.glow.material as THREE.SpriteMaterial).opacity = selected ? appear * 0.35 : 0;
        if (frame.badge) (frame.badge.material as THREE.SpriteMaterial).opacity = appear * 0.95;
        frame.group.visible = appear > 0.01;
        frame.image.renderOrder = selected ? 13 : 12;
        frame.border.renderOrder = selected ? 13 : 12;
      });
    }
    // Move the laid-out photos as a group so they sit centred in the free band of the screen.
    // The city anchor is often off-centre (view offset, flight), so anchor-relative placement alone drifts.
    if (photoFrames.length > 0 && photoReveal > 0.05) {
      globe.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      photoFrames.forEach((frame) => {
        const box = new THREE.Box3().setFromObject(frame.border);
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              const p = new THREE.Vector3(x, y, z).project(camera);
              const sx = (p.x * 0.5 + 0.5) * width;
              const sy = (-p.y * 0.5 + 0.5) * height;
              minX = Math.min(minX, sx);
              maxX = Math.max(maxX, sx);
              minY = Math.min(minY, sy);
              maxY = Math.max(maxY, sy);
            }
          }
        }
      });
      const portraitView = camera.aspect < 1;
      const topSafe = portraitView ? 150 : 120;
      const bottomSafe = portraitView ? 250 : 190;
      const bandCentre = topSafe + Math.max(120, height - topSafe - bottomSafe) / 2;
      const dxPx = width / 2 - (minX + maxX) / 2;
      let dyPx = bandCentre - (minY + maxY) / 2;
      // keep the grid above the pin and its label when there is room
      const anchorMemory = memories.find((item) => item.id === (cityId ?? outlineCountryFor));
      if (anchorMemory) {
        const pinWorld = globe.localToWorld(latLngToVector3(anchorMemory.lat, anchorMemory.lng, 1.03));
        const pinY = (-pinWorld.project(camera).y * 0.5 + 0.5) * height;
        const gap = 46; // clears the label centred on the pin
        if (pinY - gap < maxY + dyPx) {
          const wanted = pinY - gap - maxY;
          const lowest = topSafe - 40 - (minY + dyPx);
          dyPx += Math.max(wanted, lowest);
        }
      }
      if (Math.abs(dxPx) > 0.5 || Math.abs(dyPx) > 0.5) {
        const centre = new THREE.Box3().setFromObject(photoFrames[0].border).getCenter(new THREE.Vector3());
        const depth = Math.max(0.2, camera.position.distanceTo(centre));
        const worldPerPx = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * depth) / Math.max(1, height);
        const invGlobe = globe.getWorldQuaternion(new THREE.Quaternion()).invert();
        const camRightLocal = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).applyQuaternion(invGlobe);
        const camUpLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion).applyQuaternion(invGlobe.clone());
        const localShift = camRightLocal.multiplyScalar(dxPx * worldPerPx).add(camUpLocal.multiplyScalar(-dyPx * worldPerPx));
        photoFrames.forEach((frame) => frame.group.position.add(localShift));
      }
    }
    photoRoot.visible = photoFrames.length > 0;

    pulses.forEach((pulse) => {
      // Hide travelling arc sparks in city mode — they read as large white discs when many
      // European routes cross the Alps under a close camera.
      pulse.mesh.visible = !cityId && arcsReveal > 0.2;
      if (!pulse.mesh.visible) return;
      const t = (time * 0.12 + pulse.offset) % 1;
      const scaled = t * (pulse.points.length - 1);
      const index = Math.floor(scaled);
      const next = Math.min(pulse.points.length - 1, index + 1);
      const localT = scaled - index;
      pulse.mesh.position.copy(pulse.points[index]).lerp(pulse.points[next], localT);
      const mat = pulse.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.28 * arcsReveal;
    });

    const viewShift = photoReveal * (camera.aspect < 1 ? -0.1 : -0.06);
    if (Math.abs(viewShift - appliedViewShift) > 0.0005) {
      appliedViewShift = viewShift;
      if (viewShift > 0.001) camera.setViewOffset(width, height, 0, -height * viewShift, width, height);
      else camera.clearViewOffset();
    }
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  resize();
  tick();

  return {
    setMemories(next) {
      memories = next;
      rebuildMarkers();
      rebuildPhotoOutlines();
    },
    focusMemory(id) {
      const memory = memories.find((item) => item.id === id);
      if (!memory) return Promise.resolve();
      const local = latLngToVector3(memory.lat, memory.lng, 1);
      setFocus(id, focusId !== id);
      return beginFlight(facingQuaternion(local, cameraDirection()), cityId ? cityDistance() : fittedRadius * 0.9);
    },
    resetView() {
      exploreCountry = null;
      if (cityId) {
        cityId = null;
        options.onCityChange?.(null);
      }
      palmZoom = false;
      palmZoom = false;
      labelsHidden = false;
      return beginFlight(homeQuaternion.clone(), fittedRadius);
    },
    rotateBy(dx, dy) {
      flyTarget = null;
      resolveFlight();
      rotateInternal(dx, dy);
      if (!cityId) snapPending = true;
    },
    gestureRotate(dx, dy) {
      if (!cityId) rotateZoomUntil = performance.now() + 700;
      flyTarget = null;
      resolveFlight();
      // rotating means the user is choosing again: release the locked centre-country highlight,
      // but only after a deliberate rotation (ignore tiny palm shifts when changing hand pose)
      if (centerCountry) {
        centerLockDrift += Math.hypot(dx, dy);
        if (centerLockDrift > 0.09) clearCenterCountry();
      }
      rotateInternal(dx, dy);
      if (!cityId) snapPending = true;
      inertiaYaw = dx * 0.35;
      inertiaPitch = dy * 0.35;
      lastGestureRotateAt = performance.now();
    },
    pauseAutoRotate() {
      lastInteract = performance.now();
    },
    focusCenterCountry() {
      return focusCenterCountry();
    },
    getCenterCountry() {
      return centerCountry;
    },
    getCountryTargetMemoryId() {
      return countryFocusMemory ?? focusId ?? computeFocus();
    },
    getQuaternion() {
      const q = globe.quaternion;
      return [q.x, q.y, q.z, q.w];
    },
    getRadius() {
      return radius;
    },
    getPhotoScreenBounds() {
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      globe.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      return photoFrames.map((frame, index) => {
        const box = new THREE.Box3().setFromObject(frame.border);
        let left = Infinity;
        let right = -Infinity;
        let top = Infinity;
        let bottom = -Infinity;
        for (const x of [box.min.x, box.max.x]) {
          for (const y of [box.min.y, box.max.y]) {
            for (const z of [box.min.z, box.max.z]) {
              const p = new THREE.Vector3(x, y, z).project(camera);
              const sx = (p.x * 0.5 + 0.5) * width;
              const sy = (-p.y * 0.5 + 0.5) * height;
              left = Math.min(left, sx);
              right = Math.max(right, sx);
              top = Math.min(top, sy);
              bottom = Math.max(bottom, sy);
            }
          }
        }
  return { index, left, right, top, bottom };
      });
    },
    zoomBy(delta) {
      handleZoomDelta(delta * 600);
    },
    setPalmZoom(active) {
      palmZoom = active;
      if (active && !cityId && focusId && !revealPending) {
        void enterCityMode(focusId);
      }
      lastInteract = performance.now();
    },
    setLabelsHidden(hidden: boolean) {
      labelsHidden = hidden;
    },
    getFacingMemoryId() {
      if (highlightedId) return highlightedId;
      let bestId: string | null = null;
      let best = -Infinity;
      const facingDir = cameraDirection();
      markers.forEach((marker) => {
        const facing = marker.local.clone().applyQuaternion(globe.quaternion).normalize().dot(facingDir);
        if (facing > best) {
          best = facing;
          bestId = marker.id;
        }
      });
      return bestId;
    },
    resize,
    prepareReveal() {
      revealPending = true;
      arcsReveal = 0;
      cityId = null;
      focusId = null;
      highlightedId = null;
      clearFilaments();
      clearPhotos();
      showOutlineFor(null);
      outlineOpacity = 0;
      flyTarget = null;
      resolveFlight();
      globe.quaternion.copy(homeQuaternion);
      targetRadius = fittedRadius;
      radius = fittedRadius;
      camera.position.setLength(radius);
      lastInteract = performance.now();
      clearStreams();
      markers.forEach((marker) => {
        marker.reveal = 0;
        marker.ignite = 0;
      });
    },
    playReveal() {
      if (!revealPending) return Promise.resolve();
      clearStreams();
      clearFilaments();
      const ordered = [...markers];
      const origin = cameraDirection().applyQuaternion(globe.quaternion.clone().invert()).normalize().multiplyScalar(1.7);
      ordered.forEach((marker, index) => {
        const target = marker.local.clone().normalize();
        const mid = origin.clone().normalize().add(target).multiplyScalar(0.5);
        const side = new THREE.Vector3().crossVectors(origin, target);
        if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
        side.normalize().multiplyScalar((index % 2 === 0 ? 1 : -1) * (0.18 + (index % 3) * 0.06));
        const control = mid.normalize().multiplyScalar(1.55 + (index % 3) * 0.1).add(side);
        const curve = new THREE.QuadraticBezierCurve3(origin.clone(), control, target.clone().multiplyScalar(1.01));
        launchFilament({
          curve,
          targetId: marker.id,
          delay: 0.1 + index * 0.24,
          duration: 1.45,
          hold: 0.35,
          revealOnLand: true,
        });
      });
      openingClock = 0;
      lastInteract = performance.now();
      return new Promise((resolve) => {
        revealResolve = resolve;
        window.setTimeout(() => {
          if (revealResolve === resolve) finishReveal();
        }, 1500 + ordered.length * 240 + 2600);
      });
    },
    enterCity(id) {
      if (revealPending) finishReveal();
      centerCountry = null;
      countryFocusMemory = null;
      return enterCityMode(id);
    },
    exitCity() {
      return exitCityMode();
    },
    getCityId() {
      return cityId;
    },
    getFocusId() {
      return focusId;
    },
    setPhotoIndex(index) {
      const count = photoFrames.length;
      if (count === 0) {
        photoIndex = Math.max(0, index);
        return;
      }
      photoIndex = ((index % count) + count) % count;
    },
    stepPhoto(direction) {
      const count = photoFrames.length;
      if (count === 0) return 0;
      photoIndex = (photoIndex + direction + count) % count;
      return photoIndex;
    },
    getPhotoIndex() {
      return photoIndex;
    },
    getPhotoCount() {
      return photoFrames.length;
    },
    enterCountry(name) {
      if (revealPending) finishReveal();
      return enterCountryMode(name);
    },
    faceCountry(name) {
      const c = countryCentroid(name);
      if (!c) return;
      globe.quaternion.copy(facingQuaternion(c.local, cameraDirection()));
      flyTarget = null;
      inertiaYaw = 0;
      inertiaPitch = 0;
    },
    getCountryMemoryId(country) {
      const inCountry = memories.filter((m) => findCountryName(m) === country);
      if (inCountry.length === 0) return null;
      if (countryFocusMemory && inCountry.some((m) => m.id === countryFocusMemory)) return countryFocusMemory;
      const hit = screenCenterHit();
      if (!hit) return inCountry[0].id;
      const local = hit.clone().sub(globe.position).applyQuaternion(globe.quaternion.clone().invert()).normalize();
      return inCountry.reduce((best, m) => {
        const d = latLngToVector3(m.lat, m.lng, 1).distanceTo(local);
        const bd = latLngToVector3(best.lat, best.lng, 1).distanceTo(local);
        return d < bd ? m : best;
      }, inCountry[0]).id;
    },
    setIdleSpinSuppressed(suppressed) {
      idleSpinSuppressed = suppressed;
    },
    getSettledPhotoId() {
      return settledPhotoId;
    },
    getNearestPhotoId() {
      return nearestPhotoMemory()?.id ?? null;
    },
    getPhotoOutlineCountries() {
      return [...photoOutlineCountries];
    },
    getExploreCountry() {
      return exploreCountry;
    },
    isCountryExploring() {
      return exploreCountry !== null;
    },
    getGlobeScreenFraction() {
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      const d = camera.position.distanceTo(globe.position);
      const angular = Math.asin(Math.min(1, EARTH_RADIUS / d));
      const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
      void height;
      return Math.tan(angular) / Math.tan(halfH) * (width / width);
    },
    zoomScale(factor) {
      handleZoomScale(factor);
    },
    setFocusEnabled(enabled) {
      focusEnabled = enabled;
    },
    skipReveal() {
      finishReveal();
    },
    dispose() {
      disposed = true;
      window.cancelAnimationFrame(frame);
      resolveFlight();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      clearGroup(markerRoot);
      clearGroup(arcRoot);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('orientationchange', onWindowResize);
      window.visualViewport?.removeEventListener('resize', onWindowResize);
      renderer.dispose();
      starMap.dispose();
      starTexture.dispose();
      host.replaceChildren();
    },
  };
}
