import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Memory } from '../data/memories';
import { facingQuaternion, greatCirclePoints, latLngToVector3 } from './coords';

const EARTH_RADIUS = 1;
const MIN_RADIUS = 2.05;
const MAX_RADIUS = 8.4;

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
  glow.addColorStop(0, 'rgba(255, 244, 226, 0.95)');
  glow.addColorStop(0.28, 'rgba(255, 206, 168, 0.55)');
  glow.addColorStop(1, 'rgba(255, 176, 150, 0)');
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
  ctx.fillStyle = '#fff6ea';
  ctx.shadowColor = 'rgba(255, 206, 160, 0.9)';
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
  glow.addColorStop(0, 'rgba(255, 236, 214, 1)');
  glow.addColorStop(0.35, 'rgba(255, 196, 168, 0.55)');
  glow.addColorStop(1, 'rgba(255, 180, 160, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function oceanMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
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
      uniform float uTime;
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 normal = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float ndv = max(dot(normal, viewDir), 0.0);
        float fresnel = pow(1.0 - ndv, 2.35);
        vec3 deep = vec3(0.145, 0.055, 0.145);
        vec3 blush = vec3(0.38, 0.14, 0.26);
        vec3 rim = vec3(0.96, 0.74, 0.62);
        vec3 color = mix(deep, blush, ndv * 0.72);
        color = mix(color, rim, fresnel * 0.92);
        vec3 lightDir = normalize(vec3(-0.35, 0.72, 0.55));
        float spec = pow(max(dot(reflect(-lightDir, normal), viewDir), 0.0), 36.0);
        float shimmer = 0.5 + 0.5 * sin(uTime * 0.7 + vPosW.y * 4.0);
        color += vec3(1.0, 0.86, 0.74) * spec * (0.22 + shimmer * 0.08);
        gl_FragColor = vec4(color, 0.96);
      }
    `,
    transparent: true,
  });
}

function atmosphereMaterial(power: number, intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uPower: { value: power },
      uIntensity: { value: intensity },
      uColor: { value: new THREE.Color('#f0c2b0') },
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
      varying vec3 vNormalW;
      varying vec3 vPosW;
      void main() {
        vec3 normal = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vPosW);
        float fresnel = pow(1.0 - abs(dot(normal, viewDir)), uPower);
        gl_FragColor = vec4(uColor, fresnel * uIntensity);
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
        vec3 deep = vec3(0.047, 0.027, 0.094);
        vec3 plum = vec3(0.12, 0.06, 0.18);
        vec3 rose = vec3(0.42, 0.22, 0.34);
        vec3 lavender = vec3(0.28, 0.18, 0.38);
        vec3 color = mix(deep, plum, 0.55 + p.y * 0.2);
        color = mix(color, rose, mist * 0.28);
        color = mix(color, lavender, smoothstep(0.1, 0.8, p.x) * 0.16);
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

export function createGlobe(host: HTMLElement, options: GlobeOptions): GlobeHandle {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);
  camera.position.set(0, 0.22, 3.6);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor('#0c0718', 1);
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
    starColors.push(1, 0.86 + warm * 0.1, 0.74 + warm * 0.16);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
  const stars = new THREE.Points(
    starGeometry,
    new THREE.PointsMaterial({
      size: 0.045,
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
      color: '#f3c7b4',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(bokeh);

  const ocean = new THREE.Mesh(new THREE.SphereGeometry(EARTH_RADIUS, 72, 72), oceanMaterial());
  globe.add(ocean);

  const landPositions: number[] = [];
  const landColors: number[] = [];
  const landSeeds: number[] = [];
  const rose = new THREE.Color('#f0c2a4');
  const champagne = new THREE.Color('#ffe7c8');
  const blush = new THREE.Color('#f3b7c6');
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
      color: '#ffd7c2',
      transparent: true,
      opacity: 0.15,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  globe.add(sparkles);

  const graticule = new THREE.Group();
  const lineMaterial = new THREE.LineBasicMaterial({
    color: '#e7c2b0',
    transparent: true,
    opacity: 0.12,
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

  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 64), atmosphereMaterial(3.1, 0.72));
  const halo = new THREE.Mesh(new THREE.SphereGeometry(1.08, 64, 64), atmosphereMaterial(2.2, 0.28));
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
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const fitFov = Math.min(vFov, hFov);
    return THREE.MathUtils.clamp(1.34 / Math.tan(fitFov / 2), 3.35, 7.6);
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
          color: '#f6d2bc',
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
      markers.push({ id: memory.id, local, group, star, ring, hit, label, labelEl, phase: index * 0.7 });
    });

    for (let i = 0; i < ordered.length - 1; i += 1) {
      const from = latLngToVector3(ordered[i].lat, ordered[i].lng, 1);
      const to = latLngToVector3(ordered[i + 1].lat, ordered[i + 1].lng, 1);
      const points = greatCirclePoints(from, to, 72, 1);
      const curve = new THREE.CatmullRomCurve3(points);
      const tube = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 96, 0.0026, 6, false),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#f0c7a4' : '#e7a8b6',
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      arcRoot.add(tube);

      const glow = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 96, 0.006, 6, false),
        new THREE.MeshBasicMaterial({
          color: '#f3c2ae',
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        }),
      );
      arcRoot.add(glow);

      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 12, 12),
        new THREE.MeshBasicMaterial({
          color: '#ffe6cc',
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
    const width = host.clientWidth || window.innerWidth;
    const height = host.clientHeight || window.innerHeight;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    labelRenderer.setSize(width, height);
    const landMat = land.material as THREE.ShaderMaterial;
    landMat.uniforms.uPixelRatio.value = pixelRatio;
    const nextFit = fitDistance();
    if (Math.abs(targetRadius - fittedRadius) < 0.08) {
      targetRadius = nextFit;
      radius = nextFit;
      camera.position.setLength(radius);
    }
    fittedRadius = nextFit;
  }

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
    } else if (!dragging && performance.now() - lastInteract > 4200) {
      const idle = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), dt * 0.035);
      globe.quaternion.premultiply(idle);
    }

    const oceanMat = ocean.material as THREE.ShaderMaterial;
    oceanMat.uniforms.uTime.value = time;
    const landMat = land.material as THREE.ShaderMaterial;
    landMat.uniforms.uTime.value = time;
    const boost = palmZoom ? 1.55 : 1;
    landMat.uniforms.uBoost.value += (boost - landMat.uniforms.uBoost.value) * (1 - Math.exp(-dt * 3));
    (sparkles.material as THREE.PointsMaterial).opacity += ((palmZoom ? 0.72 : 0.16) - (sparkles.material as THREE.PointsMaterial).opacity) * (1 - Math.exp(-dt * 3));
    (sparkles.material as THREE.PointsMaterial).size = palmZoom ? 0.055 : 0.032;
    (nebula.material as THREE.ShaderMaterial).uniforms.uTime.value = time;
    stars.rotation.y += dt * 0.008;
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
      if (labelsHidden || facing < 0.16) return;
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
      marker.star.visible = facing > -0.05;
      marker.ring.visible = facing > -0.02;
      const pulse = 1 + Math.sin(time * 2.2 + marker.phase) * 0.12;
      const active = marker.id === highlightedId;
      marker.star.scale.setScalar((active ? 0.15 : 0.11) * pulse);
      marker.ring.scale.setScalar(pulse * (active ? 1.35 : 1));
      const ringMat = marker.ring.material as THREE.MeshBasicMaterial;
      ringMat.opacity = (active ? 0.95 : 0.55) * (0.65 + 0.35 * Math.sin(time * 2.4 + marker.phase));
      marker.labelEl.classList.toggle('is-active', active);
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
      renderer.dispose();
      starMap.dispose();
      starTexture.dispose();
      host.replaceChildren();
    },
  };
}
