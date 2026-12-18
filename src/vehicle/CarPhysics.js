import * as THREE from 'three';

export class CarPhysics {
  constructor(track, options = {}) {
    this.track = track;
    this.id = options.id || 'player';
    this.name = options.name || 'PLAYER';
    this.isPlayer = Boolean(options.isPlayer);
    this.color = options.color || '#e11d48';

    // Performance parameters
    this.maxSpeed = options.maxSpeed || 68;         // ~245 km/h
    this.nitroMaxSpeed = options.nitroMaxSpeed || 84; // ~302 km/h
    this.accel = options.accel || 31;
    this.brakeDecel = 52;
    this.reverseMaxSpeed = 20;

    // Callbacks
    this.onCollision = options.onCollision || null;
    this.onLapComplete = options.onLapComplete || null;

    this.reset(0, 0);
  }

  reset(startSampleIdx = 0, lateralOffset = 0) {
    const sample = this.track.getSample(startSampleIdx);
    this.x = sample.pos.x + sample.right.x * lateralOffset;
    this.z = sample.pos.z + sample.right.z * lateralOffset;
    this.yaw = sample.yaw;

    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.steerAngle = 0;

    this.nitro = 100;
    this.isDrifting = false;
    this.isNitro = false;
    this.isBraking = false;
    this.isOffTrack = false;
    this.wrongWay = false;

    // Track progress & lap tracking
    this.trackIndex = sample.index;
    this.trackS = sample.s;
    this.lastS = sample.s;
    this.lap = 1;
    this.checkpointMask = 0; // bits 0, 1, 2 for 25%, 50%, 75%
    this.lapTime = 0;
    this.bestLapTime = Infinity;
    this.totalTime = 0;
    this.finished = false;
    this.finishTime = 0;
    this.totalProgress = sample.s - (sample.s > this.track.totalLength * 0.5 ? this.track.totalLength : 0);
  }

  resetToTrack() {
    const sample = this.track.getSample(this.trackIndex);
    this.x = sample.pos.x;
    this.z = sample.pos.z;
    this.yaw = sample.yaw;
    this.vx = 0;
    this.vz = 0;
    this.speed = 0;
    this.lateralSpeed = 0;
    this.wrongWay = false;
  }

  update(input, dt, raceActive = true) {
    if (!raceActive) {
      this.isBraking = false;
      this.isNitro = false;
      this.isDrifting = false;
      return;
    }

    if (!this.finished) {
      this.lapTime += dt;
      this.totalTime += dt;
    }

    const throttle = THREE.MathUtils.clamp(input.throttle || 0, 0, 1);
    const brake = THREE.MathUtils.clamp(input.brake || 0, 0, 1);
    const steerInput = THREE.MathUtils.clamp(input.steer || 0, -1, 1);
    const handbrake = Boolean(input.handbrake);
    const wantNitro = Boolean(input.nitro) && this.nitro > 1 && throttle > 0.1;

    // Forward & right basis vectors (nose = +Z)
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = -Math.cos(this.yaw);
    const rz = Math.sin(this.yaw);

    let forwardSpeed = this.vx * fx + this.vz * fz;
    let latSpeed = this.vx * rx + this.vz * rz;

    // Nitro management
    this.isNitro = wantNitro;
    if (this.isNitro) {
      this.nitro = Math.max(0, this.nitro - 27 * dt);
    } else {
      const recharge = this.isDrifting ? 24 : 4.5;
      this.nitro = Math.min(100, this.nitro + recharge * dt);
    }

    // Determine effective top speed
    const offTrackFactor = this.isOffTrack ? 0.62 : 1.0;
    const currentMaxSpeed = (this.isNitro ? this.nitroMaxSpeed : this.maxSpeed) * offTrackFactor;

    // Longitudinal acceleration & braking
    this.isBraking = brake > 0.1 && forwardSpeed > 1.5;

    if (throttle > 0) {
      const nitroBoost = this.isNitro ? 21 : 0;
      const speedRatio = Math.max(0, forwardSpeed / currentMaxSpeed);
      const accelCurve = Math.max(0.25, 1 - speedRatio * 0.68);
      forwardSpeed += (this.accel * throttle * accelCurve + nitroBoost) * dt;
    }

    if (brake > 0) {
      if (forwardSpeed > 1.0) {
        forwardSpeed -= this.brakeDecel * brake * dt;
        if (forwardSpeed < 0) forwardSpeed = 0;
      } else {
        forwardSpeed -= 18 * brake * dt;
        if (forwardSpeed < -this.reverseMaxSpeed) forwardSpeed = -this.reverseMaxSpeed;
      }
    }

    // Rolling resistance & aerodynamic drag
    const drag = this.isOffTrack ? 1.65 : (throttle > 0 ? 0.14 : 0.55);
    forwardSpeed -= forwardSpeed * drag * dt;
    if (forwardSpeed > currentMaxSpeed) {
      forwardSpeed = THREE.MathUtils.lerp(forwardSpeed, currentMaxSpeed, Math.min(1, dt * 3.5));
    }

    // Smooth steering angle
    this.steerAngle = THREE.MathUtils.lerp(this.steerAngle, steerInput, Math.min(1, dt * 11));

    // Speed-sensitive yaw rate
    const absSpeed = Math.abs(forwardSpeed);
    const driftActive = handbrake && absSpeed > 15 && Math.abs(this.steerAngle) > 0.12;
    this.isDrifting = driftActive || (Math.abs(latSpeed) > 6.5 && absSpeed > 18);

    if (absSpeed > 0.4) {
      const dirSign = forwardSpeed >= 0 ? 1 : -1;
      const lowSpeedFactor = Math.min(1, absSpeed / 10);
      const highSpeedDamp = 1 / (1 + absSpeed * 0.014);
      const driftTurnBonus = driftActive ? 1.38 : 1.0;
      const yawRate = this.steerAngle * 2.35 * lowSpeedFactor * highSpeedDamp * driftTurnBonus * dirSign;
      this.yaw += yawRate * dt;
    }

    // Lateral grip (drift slides smoothly, normal driving grips cleanly)
    const grip = driftActive ? 2.4 : (this.isOffTrack ? 4.2 : 9.2);
    latSpeed *= Math.exp(-grip * dt);

    // Slight speed bleed during hard handbrake drift
    if (driftActive) {
      forwardSpeed *= 1 - 0.18 * dt;
    }

    // Reconstruct world velocity using updated yaw
    const nfx = Math.sin(this.yaw);
    const nfz = Math.cos(this.yaw);
    const nrx = -Math.cos(this.yaw);
    const nrz = Math.sin(this.yaw);

    this.vx = nfx * forwardSpeed + nrx * latSpeed;
    this.vz = nfz * forwardSpeed + nrz * latSpeed;
    this.x += this.vx * dt;
    this.z += this.vz * dt;

    this.speed = forwardSpeed;
    this.lateralSpeed = latSpeed;

    this._resolveTrackConstraints();
    this._updateLapProgress();
  }

  _resolveTrackConstraints() {
    const proj = this.track.projectPoint(this.x, this.z, this.trackIndex);
    this.trackIndex = proj.index;
    this.lastS = this.trackS;
    this.trackS = proj.s;

    const absLat = Math.abs(proj.lateral);
    this.isOffTrack = absLat > this.track.roadHalfWidth + this.track.curbWidth;

    const maxLat = this.track.barrierHalfWidth - 1.35;
    if (absLat > maxLat) {
      const sign = Math.sign(proj.lateral);
      const excess = absLat - maxLat;
      this.x -= proj.sample.right.x * sign * excess;
      this.z -= proj.sample.right.z * sign * excess;

      // Project velocity along track tangent and damp slightly
      const vDotT = this.vx * proj.sample.tangent.x + this.vz * proj.sample.tangent.z;
      const impact = Math.abs(this.vx * proj.sample.right.x + this.vz * proj.sample.right.z);
      this.vx = proj.sample.tangent.x * vDotT * 0.82;
      this.vz = proj.sample.tangent.z * vDotT * 0.82;
      this.speed = vDotT * 0.82;

      if (impact > 4 && this.onCollision) {
        this.onCollision(impact);
      }
    }

    // Wrong-way detection
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const headingDot = fx * proj.sample.tangent.x + fz * proj.sample.tangent.z;
    this.wrongWay = this.speed > 4 && headingDot < -0.35;
  }

  _updateLapProgress() {
    const L = this.track.totalLength;
    const normS = this.trackS / L;

    // Mark checkpoints sequentially (25%, 50%, 75%)
    if (normS > 0.22 && normS < 0.40) this.checkpointMask |= 1;
    if (normS > 0.45 && normS < 0.65 && (this.checkpointMask & 1)) this.checkpointMask |= 2;
    if (normS > 0.70 && normS < 0.90 && (this.checkpointMask & 2)) this.checkpointMask |= 4;

    // Crossing start/finish line forward
    if (this.lastS > L * 0.85 && this.trackS < L * 0.15 && this.checkpointMask === 7) {
      if (!this.finished) {
        if (this.lapTime < this.bestLapTime) {
          this.bestLapTime = this.lapTime;
        }
        const completedLap = this.lap;
        this.lap += 1;
        this.lapTime = 0;
        this.checkpointMask = 0;
        if (this.onLapComplete) {
          this.onLapComplete(this, completedLap);
        }
      }
    }

    // Continuous progress metric for live leaderboard sorting
    const effectiveS = (this.lap === 1 && this.checkpointMask === 0 && this.trackS > L * 0.85)
      ? this.trackS - L
      : this.trackS;
    this.totalProgress = (this.lap - 1) * L + effectiveS;
  }

  getSpeedKmh() {
    return Math.round(Math.abs(this.speed) * 3.6);
  }

  getGearAndRpm() {
    const kmh = this.getSpeedKmh();
    if (this.speed < -0.5) return { gear: 'R', rpm: Math.min(1, kmh / 70) };
    const thresholds = [0, 48, 92, 138, 185, 232, 310];
    let gear = 1;
    for (let i = 1; i < thresholds.length; i++) {
      if (kmh >= thresholds[i - 1]) gear = i;
    }
    const low = thresholds[gear - 1];
    const high = thresholds[gear];
    const rpm = THREE.MathUtils.clamp(0.18 + ((kmh - low) / Math.max(1, high - low)) * 0.82, 0.15, 1);
    return { gear: String(gear), rpm };
  }
}
