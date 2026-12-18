import * as THREE from 'three';

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class RemoteCar {
  constructor(track, info) {
    this.track = track;
    this.id = info.id;
    this.name = info.name;
    this.color = info.color;
    this.isPlayer = false;
    this.isRemote = true;

    this.x = 0;
    this.z = 0;
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;
    this.isBraking = false;
    this.isNitro = false;
    this.isDrifting = false;

    this.lap = 1;
    this.totalProgress = 0;
    this.finished = false;
    this.finishTime = 0;

    // Interpolation targets
    this.targetX = 0;
    this.targetZ = 0;
    this.targetYaw = 0;
    this.hasSnapshot = false;
  }

  placeOnGrid(sampleIdx, lateralOffset) {
    const sample = this.track.getSample(sampleIdx);
    this.x = sample.pos.x + sample.right.x * lateralOffset;
    this.z = sample.pos.z + sample.right.z * lateralOffset;
    this.yaw = sample.yaw;
    this.targetX = this.x;
    this.targetZ = this.z;
    this.targetYaw = this.yaw;
    this.totalProgress = sample.s - (sample.s > this.track.totalLength * 0.5 ? this.track.totalLength : 0);
  }

  applySnapshot(s) {
    if (!s) return;
    if (!this.hasSnapshot) {
      this.x = s.x;
      this.z = s.z;
      this.yaw = s.yaw;
      this.hasSnapshot = true;
    }
    this.targetX = s.x;
    this.targetZ = s.z;
    this.targetYaw = s.yaw;
    this.speed = s.speed || 0;
    this.vx = Math.sin(s.yaw) * this.speed;
    this.vz = Math.cos(s.yaw) * this.speed;
    this.lateralSpeed = s.lateralSpeed || 0;
    this.steerAngle = s.steerAngle || 0;
    this.isBraking = Boolean(s.isBraking);
    this.isNitro = Boolean(s.isNitro);
    this.isDrifting = Boolean(s.isDrifting);
    this.lap = s.lap || 1;
    this.totalProgress = s.totalProgress ?? this.totalProgress;
    this.finished = Boolean(s.finished);
    this.finishTime = s.finishTime || 0;
  }

  update(dt) {
    if (!this.hasSnapshot) return;
    // Extrapolate slightly along velocity and smoothly converge to latest snapshot
    this.targetX += this.vx * dt * 0.35;
    this.targetZ += this.vz * dt * 0.35;

    const alpha = Math.min(1, dt * 14);
    const dist = Math.hypot(this.targetX - this.x, this.targetZ - this.z);
    if (dist > 18) {
      // Snap if teleported/reset
      this.x = this.targetX;
      this.z = this.targetZ;
      this.yaw = this.targetYaw;
    } else {
      this.x = THREE.MathUtils.lerp(this.x, this.targetX, alpha);
      this.z = THREE.MathUtils.lerp(this.z, this.targetZ, alpha);
      this.yaw = lerpAngle(this.yaw, this.targetYaw, alpha);
    }
  }
}
