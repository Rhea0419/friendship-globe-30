import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Memory } from '../data/memories';
import { facingQuaternion, greatCirclePoints, latLngToVector3 } from './coords';
import { publicUrl } from '../lib/publicUrl';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const EARTH_RADIUS = 1;
const MIN_RADIUS = 2.05;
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
};

type GlobeOptions = {
  landPoints: Array<[number, number]>;
  onSelect: (id: string) => void;
  onInteract: () => void;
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
  const glow = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  glow.addColorStop(0, 'rgba(255, 250, 238, 0.98)');
  glow.addColorStop(0.26, 'rgba(240, 205, 140, 0.6)');
  glow.addColorStop(1, 'rgba(232, 189, 112, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.translate(64, 64);
  ctx.beginPath();
  for (let i = 0; i < 8; i += 1) {
    const radius = i % 2 === 0 ? 28 : 11;
    const angle = (Math.PI / 4) * i - Math.PI / 2;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = '#fff6df';
  ctx.shadowColor = 'rgba(240, 205, 140, 0.95)';
  ctx.shadowBlur = 12;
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
    const margin = aspect < 1 ? 1.5 : 1.42;
    return THREE.MathUtils.clamp(margin / Math.tan(fitFov / 2), 3.2, 9.5);
  }

  let fittedRadius = 3.6;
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
    arcsReveal = 1;
    markers.forEach((marker) => {
      marker.reveal = 1;
    });
    clearStreams();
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
      star.scale.setScalar(0.11);
      star.position.copy(local);

      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.028, 0.04, 40),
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
        new THREE.SphereGeometry(0.07, 12, 12),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      hit.position.copy(local);
      hit.userData.memoryId = memory.id;

      const labelEl = document.createElement('div');
      labelEl.className = 'pin-label';
      labelEl.innerHTML = `<span class="pin-city"></span><span class="pin-year"></span>`;
      const cityEl = labelEl.querySelector('.pin-city');
      const yearEl = labelEl.querySelector('.pin-year');
      if (cityEl) cityEl.textContent = memory.city;
      if (yearEl) yearEl.textContent = String(memory.year);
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
      const curve = new THREE.CatmullRomCurve3(points);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 96, 0.0026, 6, false),
        new THREE.MeshBasicMaterial({
          color: '#f0c97d',
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      arcRoot.add(tube);

      const glow = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 96, 0.006, 6, false),
        new THREE.MeshBasicMaterial({
          color: '#e8c582',
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        }),
      );
      arcRoot.add(glow);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 12, 12),
        new THREE.MeshBasicMaterial({
          color: '#fff6df',
          transparent: true,
          opacity: 0.95,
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

  function pickMemory(event: PointerEvent): string | null {
    const pointer = pointerPosition(event);
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
    const hits = raycaster.intersectObjects(
      markers.map((marker) => marker.hit),
      false,
    );
    const hit = hits.find((item) => {
      const world = item.object.getWorldPosition(new THREE.Vector3());
      const facing = world.clone().sub(globe.position).normalize().dot(cameraDirection());
      return facing > 0.05;
    });
    return hit ? String(hit.object.userData.memoryId) : null;
  }

  const activePointers = new Map<number, { x: number; y: number }>();

  function onPointerDown(event: PointerEvent) {
    renderer.domElement.setPointerCapture(event.pointerId);
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragging = true;
    pointerMoved = false;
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
        targetRadius = clamp(targetRadius * (pinchDistance / Math.max(distance, 1)), MIN_RADIUS, MAX_RADIUS);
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
      rotateInternal(-dx * 0.005, -dy * 0.0042);
    }
    lastPointer = { x: event.clientX, y: event.clientY };
  }

  function onPointerUp(event: PointerEvent) {
    activePointers.delete(event.pointerId);
    if (activePointers.size < 2) pinchDistance = 0;
    if (activePointers.size === 0) {
      dragging = false;
      if (!pointerMoved) {
        const id = pickMemory(event);
        if (id) {
          highlightedId = id;
          options.onSelect(id);
        }
      }
    }
    lastInteract = performance.now();
  }

  function onWheel(event: WheelEvent) {
    event.preventDefault();
    targetRadius = clamp(targetRadius + event.deltaY * 0.0016, MIN_RADIUS, MAX_RADIUS);
    lastInteract = performance.now();
    options.onInteract();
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
    radius += (targetRadius - radius) * (1 - Math.exp(-dt * 4.2));
    camera.position.setLength(radius);
    camera.lookAt(globe.position);

    if (flyTarget) {
      globe.quaternion.slerp(flyTarget, 1 - Math.exp(-dt * 3.4));
      if (globe.quaternion.angleTo(flyTarget) < 0.012 && Math.abs(radius - targetRadius) < 0.03) {
        globe.quaternion.copy(flyTarget);
        flyTarget = null;
        resolveFlight();
      }
    } else if (!dragging && !revealPending && performance.now() - lastInteract > 4200) {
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
      placed.push({ x, y });
      visibleLabels.add(marker.id);
    });

    markers.forEach((marker) => {
      const world = marker.local.clone().applyQuaternion(globe.quaternion);
      const facing = world.normalize().dot(facingDir);
      marker.labelEl.style.opacity = visibleLabels.has(marker.id) ? '1' : '0';
      marker.star.visible = facing > -0.05 && marker.reveal > 0;
      marker.ring.visible = facing > -0.02 && marker.reveal > 0;
      marker.ignite = Math.max(0, marker.ignite - dt * 1.1);
      const starMat = marker.star.material as THREE.SpriteMaterial;
      starMat.opacity = marker.reveal;
      const pulse = 1 + Math.sin(time * 2.2 + marker.phase) * 0.12 + marker.ignite * 1.6;
      const active = marker.id === highlightedId;
      marker.star.scale.setScalar((active ? 0.15 : 0.11) * pulse);
      marker.ring.scale.setScalar(pulse * (active ? 1.35 : 1));
      const ringMat = marker.ring.material as THREE.MeshBasicMaterial;
      ringMat.opacity = (active ? 0.95 : 0.55) * (0.65 + 0.35 * Math.sin(time * 2.4 + marker.phase));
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

    pulses.forEach((pulse) => {
      const t = (time * 0.12 + pulse.offset) % 1;
      const scaled = t * (pulse.points.length - 1);
      const index = Math.floor(scaled);
      const next = Math.min(pulse.points.length - 1, index + 1);
      const localT = scaled - index;
      pulse.mesh.position.copy(pulse.points[index]).lerp(pulse.points[next], localT);
    });

    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }

  resize();
  tick();

  return {
    setMemories(next) {
      memories = next;
      rebuildMarkers();
    },
    focusMemory(id) {
      const memory = memories.find((item) => item.id === id);
      if (!memory) return Promise.resolve();
      highlightedId = id;
      const local = latLngToVector3(memory.lat, memory.lng, 1);
      return beginFlight(facingQuaternion(local, cameraDirection()), Math.max(MIN_RADIUS, fittedRadius * 0.78));
    },
    resetView() {
      highlightedId = null;
      palmZoom = false;
      labelsHidden = false;
      return beginFlight(homeQuaternion.clone(), fittedRadius);
    },
    rotateBy(dx, dy) {
      flyTarget = null;
      resolveFlight();
      rotateInternal(dx, dy);
    },
    zoomBy(delta) {
      targetRadius = clamp(targetRadius + delta, MIN_RADIUS, MAX_RADIUS);
      lastInteract = performance.now();
    },
    setPalmZoom(active) {
      palmZoom = active;
      if (active) {
        targetRadius = clamp(Math.min(targetRadius, fittedRadius * 0.78), MIN_RADIUS, MAX_RADIUS);
        lastInteract = performance.now();
      }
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
      const ordered = [...markers];
      const origin = cameraDirection().applyQuaternion(globe.quaternion.clone().invert()).normalize().multiplyScalar(1.62);
      ordered.forEach((marker, index) => {
        const target = marker.local.clone().normalize().multiplyScalar(1.035);
        const mid = origin.clone().add(target).multiplyScalar(0.5);
        const side = new THREE.Vector3().crossVectors(origin, target);
        if (side.lengthSq() < 1e-6) side.set(0, 1, 0);
        side.normalize().multiplyScalar((index % 2 === 0 ? 1 : -1) * 0.22);
        const control = mid.normalize().multiplyScalar(1.95 + (index % 3) * 0.12).add(side);
        const curve = new THREE.QuadraticBezierCurve3(origin.clone(), control, target);
        const head = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: starMap,
            color: '#fff3d0',
            transparent: true,
            depthWrite: false,
            depthTest: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        head.scale.setScalar(0.24);
        head.renderOrder = 10;
        const trailPositions = new Float32Array(TRAIL_POINTS * 3);
        const trailGeometry = new LineGeometry();
        trailGeometry.setPositions(trailPositions);
        const trailColors = new Float32Array(TRAIL_POINTS * 3);
        for (let i = 0; i < TRAIL_POINTS; i += 1) {
          const fade = Math.pow(i / (TRAIL_POINTS - 1), 1.6);
          trailColors[i * 3] = 1.0 * fade;
          trailColors[i * 3 + 1] = 0.86 * fade;
          trailColors[i * 3 + 2] = 0.55 * fade;
        }
        trailGeometry.setColors(trailColors);
        const trail = new Line2(
          trailGeometry,
          new LineMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 1,
            linewidth: 2.6,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        trail.material.resolution.set(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
        const glowGeometry = new LineGeometry();
        glowGeometry.setPositions(trailPositions);
        glowGeometry.setColors(trailColors);
        const glow = new Line2(
          glowGeometry,
          new LineMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.35,
            linewidth: 9,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        glow.material.resolution.set(host.clientWidth || window.innerWidth, host.clientHeight || window.innerHeight);
        glow.frustumCulled = false;
        glow.renderOrder = 8;
        glow.visible = false;
        trail.frustumCulled = false;
        trail.renderOrder = 9;
        head.visible = false;
        trail.visible = false;
        streamRoot.add(glow, trail, head);
        streams.push({
          markerId: marker.id,
          curve,
          head,
          trail,
          trailPositions,
          glow,
          delay: 0.2 + index * 0.3,
          duration: 1.5,
          ignited: false,
        });
      });
      streamClock = 0;
      lastInteract = performance.now();
      return new Promise((resolve) => {
        revealResolve = resolve;
        window.setTimeout(() => {
          if (revealResolve === resolve) finishReveal();
        }, 1200 + ordered.length * 260 + 2600);
      });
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
