import * as THREE from 'three';

export function latLngToVector3(lat: number, lng: number, radius: number): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lng + 180);
  return new THREE.Vector3(
    -radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.cos(phi),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

export function greatCirclePoints(
  start: THREE.Vector3,
  end: THREE.Vector3,
  segments: number,
  radius: number,
): THREE.Vector3[] {
  const from = start.clone().normalize();
  const to = end.clone().normalize();
  const omega = Math.acos(THREE.MathUtils.clamp(from.dot(to), -1, 1));
  const sinOmega = Math.sin(omega);
  const points: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    let point: THREE.Vector3;
    if (sinOmega < 1e-5) {
      point = from.clone();
    } else {
      const a = Math.sin((1 - t) * omega) / sinOmega;
      const b = Math.sin(t * omega) / sinOmega;
      point = from.clone().multiplyScalar(a).add(to.clone().multiplyScalar(b));
    }
    const lift = radius * (1.012 + 0.22 * Math.sin(Math.PI * t) * Math.min(1.15, omega));
    points.push(point.normalize().multiplyScalar(lift));
  }

  return points;
}

export function facingQuaternion(localPoint: THREE.Vector3, cameraDirection: THREE.Vector3): THREE.Quaternion {
  return new THREE.Quaternion().setFromUnitVectors(localPoint.clone().normalize(), cameraDirection.clone().normalize());
}
