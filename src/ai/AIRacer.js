import * as THREE from 'three';

export class AIRacer {
  constructor(carPhysics, track, config = {}) {
    this.car = carPhysics;
    this.track = track;
    this.baseLaneOffset = config.laneOffset || 0;
    this.currentLaneOffset = this.baseLaneOffset;
    this.skill = config.skill || 0.94;
    this.aggression = config.aggression || 0.5;
  }

  computeInput(allCars, dt) {
    const car = this.car;
    const lookaheadSteps = Math.round(9 + Math.max(0, car.speed) * 0.16);
    const targetSample = this.track.getSample(car.trackIndex + lookaheadSteps);

    // Check if another car is blocking directly ahead
    let avoidOffset = 0;
    for (const other of allCars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.1 && dist < 15) {
        const fx = Math.sin(car.yaw);
        const fz = Math.cos(car.yaw);
        const forwardDist = dx * fx + dz * fz;
        if (forwardDist > 1.5 && forwardDist < 14) {
          const rx = -Math.cos(car.yaw);
          const rz = Math.sin(car.yaw);
          const sideDist = dx * rx + dz * rz;
          if (Math.abs(sideDist) < 3.4) {
            avoidOffset = sideDist >= 0 ? -4.2 : 4.2;
          }
        }
      }
    }

    const desiredLane = THREE.MathUtils.clamp(
      this.baseLaneOffset + avoidOffset,
      -this.track.roadHalfWidth + 2.2,
      this.track.roadHalfWidth - 2.2
    );
    this.currentLaneOffset = THREE.MathUtils.lerp(this.currentLaneOffset, desiredLane, Math.min(1, dt * 3.0));

    const tx = targetSample.pos.x + targetSample.right.x * this.currentLaneOffset;
    const tz = targetSample.pos.z + targetSample.right.z * this.currentLaneOffset;

    const desiredYaw = Math.atan2(tx - car.x, tz - car.z);
    let angleDiff = desiredYaw - car.yaw;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    const steer = THREE.MathUtils.clamp(angleDiff * 2.1, -1, 1);

    // Scan upcoming curvature to determine cornering target speed
    let maxCurvature = 0;
    for (let k = 4; k <= 28; k += 2) {
      const s = this.track.getSample(car.trackIndex + k);
      if (s.curvature > maxCurvature) maxCurvature = s.curvature;
    }

    // Curvature-based speed target
    const cornerSpeed = 30 / (0.42 + maxCurvature * 26);
    const targetSpeed = Math.min(car.maxSpeed * this.skill, Math.max(24, cornerSpeed * this.skill));

    let throttle = 1.0;
    let brake = 0.0;
    let handbrake = false;

    if (car.speed > targetSpeed + 4) {
      throttle = 0.0;
      brake = THREE.MathUtils.clamp((car.speed - targetSpeed) / 22, 0.25, 1.0);
    } else if (car.speed > targetSpeed) {
      throttle = 0.35;
    }

    if (Math.abs(angleDiff) > 0.55 && car.speed > 26) {
      handbrake = true;
    }

    // Use nitro on straight segments
    const useNitro = maxCurvature < 0.008 && Math.abs(angleDiff) < 0.14 && car.nitro > 45 && car.speed > 32 && this.skill >= 0.85;

    return {
      throttle,
      brake,
      steer,
      handbrake,
      nitro: useNitro,
    };
  }
}
