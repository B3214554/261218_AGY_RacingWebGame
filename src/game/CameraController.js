import * as THREE from 'three';

const CAMERA_MODES = [
  { id: 'chase', label: '視角: 追尾', dist: 8.6, height: 3.4, lookAhead: 12, baseFov: 62 },
  { id: 'far',   label: '視角: 遠距', dist: 12.2, height: 5.0, lookAhead: 15, baseFov: 65 },
  { id: 'hood',  label: '視角: 車頭', dist: -0.9, height: 1.42, lookAhead: 26, baseFov: 70 },
];

export class CameraController {
  constructor(camera) {
    this.camera = camera;
    this.modeIndex = 0;
    this.currentPos = new THREE.Vector3(0, 8, 95);
    this.currentLook = new THREE.Vector3(0, 1, 60);
    this.orbitAngle = 0;
  }

  getModeLabel() {
    return CAMERA_MODES[this.modeIndex].label;
  }

  cycleMode() {
    this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length;
    return this.getModeLabel();
  }

  snapToCar(car) {
    const mode = CAMERA_MODES[this.modeIndex];
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);

    this.currentPos.set(
      car.x - fx * mode.dist,
      mode.height,
      car.z - fz * mode.dist
    );
    this.currentLook.set(
      car.x + fx * mode.lookAhead,
      mode.id === 'hood' ? 1.2 : 1.5,
      car.z + fz * mode.lookAhead
    );
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);
  }

  updateMenuOrbit(targetPos, dt) {
    this.orbitAngle += dt * 0.28;
    const radius = 14;
    const x = targetPos.x + Math.cos(this.orbitAngle) * radius;
    const z = targetPos.z + Math.sin(this.orbitAngle) * radius;
    this.camera.position.set(x, 4.8, z);
    this.camera.lookAt(targetPos.x, 1.0, targetPos.z);
    if (Math.abs(this.camera.fov - 56) > 0.1) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 56, Math.min(1, dt * 4));
      this.camera.updateProjectionMatrix();
    }
  }

  update(car, dt) {
    const mode = CAMERA_MODES[this.modeIndex];
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);

    const speedRatio = THREE.MathUtils.clamp(Math.abs(car.speed) / car.maxSpeed, 0, 1.25);
    const dynamicDist = mode.id === 'hood' ? mode.dist : mode.dist + speedRatio * 1.4 + (car.isNitro ? 1.1 : 0);

    const desiredPos = new THREE.Vector3(
      car.x - fx * dynamicDist,
      mode.height,
      car.z - fz * dynamicDist
    );

    const desiredLook = new THREE.Vector3(
      car.x + fx * mode.lookAhead,
      mode.id === 'hood' ? 1.15 : 1.4,
      car.z + fz * mode.lookAhead
    );

    const posLerp = mode.id === 'hood' ? 1.0 : Math.min(1, dt * 8.5);
    const lookLerp = mode.id === 'hood' ? 1.0 : Math.min(1, dt * 11.0);

    this.currentPos.lerp(desiredPos, posLerp);
    this.currentLook.lerp(desiredLook, lookLerp);

    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.currentLook);

    const targetFov = mode.baseFov + speedRatio * 9 + (car.isNitro ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();
    }
  }
}
