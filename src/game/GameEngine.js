import * as THREE from 'three';
import { TrackBuilder } from '../track/TrackBuilder.js';
import { CarMesh } from '../vehicle/CarMesh.js';
import { CarPhysics } from '../vehicle/CarPhysics.js';
import { RemoteCar } from '../vehicle/RemoteCar.js';
import { AIRacer } from '../ai/AIRacer.js';
import { CameraController } from './CameraController.js';
import { SoundEngine } from '../audio/SoundEngine.js';

const DIFFICULTY_SKILL = {
  easy: [0.80, 0.83, 0.86],
  normal: [0.91, 0.94, 0.97],
  hard: [1.00, 1.03, 1.06],
};

const AI_ROSTER = [
  { id: 'ai1', name: 'K. TANAKA', color: '#2563eb', accent: '#38bdf8', laneOffset: -3.2 },
  { id: 'ai2', name: 'L. VERSTAP', color: '#f59e0b', accent: '#111827', laneOffset: 3.2 },
  { id: 'ai3', name: 'M. ROSSI',   color: '#10b981', accent: '#f8fafc', laneOffset: 0.0 },
];

export class GameEngine {
  constructor(container, hud) {
    this.container = container;
    this.hud = hud;
    this.state = 'MENU'; // MENU | LOBBY | COUNTDOWN | RACING | PAUSED | FINISHED
    this.mode = 'SINGLE'; // SINGLE | MULTI
    this.mp = null;

    this.config = {
      difficulty: 'normal',
      totalLaps: 3,
      playerColor: '#e11d48',
      playerName: 'PLAYER',
    };

    this.keys = {};
    this.touchControls = {
      throttle: false,
      brake: false,
      left: false,
      right: false,
      handbrake: false,
      nitro: false,
    };

    this.racers = [];       // { physics, mesh, ai, remote }
    this.remoteMap = new Map(); // id -> entry
    this.playerEntry = null;

    this.countdownTimer = 0;
    this.lastBeepStep = -1;
    this.goHideTimer = 0;
    this.syncAccum = 0;

    this.sound = new SoundEngine();

    this._initRendererAndScene();
    this.track = new TrackBuilder();
    this.scene.add(this.track.group);
    this.hud.initMinimap(this.track);

    this.cameraCtrl = new CameraController(this.camera);
    this._spawnSingleplayerRacers();
    this._bindEvents();

    this.lastFrameTime = performance.now();
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _initRendererAndScene() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x8ec5fc);
    this.scene.fog = new THREE.FogExp2(0xb8dcff, 0.00145);

    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.2, 1200);

    const hemi = new THREE.HemisphereLight(0xe0f2fe, 0x3b6e3f, 0.85);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    this.sunLight.position.set(120, 160, 80);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const d = 110;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  _clearRacers() {
    for (const r of this.racers) {
      this.scene.remove(r.mesh.group);
      r.mesh.detachParticlesFromScene(this.scene);
    }
    this.racers = [];
    this.remoteMap.clear();
    this.playerEntry = null;
  }

  _getGridSlot(slotIndex) {
    const N = this.track.sampleCount;
    const sampleIdx = (N - 4 - slotIndex * 2 + N) % N;
    const lat = slotIndex % 2 === 0 ? -3.2 : 3.2;
    return { sampleIdx, lat };
  }

  _spawnSingleplayerRacers() {
    this._clearRacers();
    this.mode = 'SINGLE';

    const skills = DIFFICULTY_SKILL[this.config.difficulty] || DIFFICULTY_SKILL.normal;

    AI_ROSTER.forEach((info, idx) => {
      let color = info.color;
      if (color.toLowerCase() === this.config.playerColor.toLowerCase()) {
        color = '#a855f7';
      }
      const slot = this._getGridSlot(idx);
      const physics = new CarPhysics(this.track, {
        id: info.id,
        name: info.name,
        isPlayer: false,
        color,
        maxSpeed: 67,
        onLapComplete: (car, completedLap) => this._handleLapComplete(car, completedLap),
      });
      physics.reset(slot.sampleIdx, slot.lat);

      const mesh = new CarMesh(color, info.accent);
      mesh.setNameTag(info.name, color);
      mesh.attachParticlesToScene(this.scene);
      mesh.updateVisuals(physics, 0.016);
      this.scene.add(mesh.group);

      const ai = new AIRacer(physics, this.track, {
        laneOffset: info.laneOffset,
        skill: skills[idx],
      });

      this.racers.push({ physics, mesh, ai, remote: null });
    });

    const playerSlot = this._getGridSlot(3);
    const playerPhysics = new CarPhysics(this.track, {
      id: 'player',
      name: this.config.playerName || 'YOU (PLAYER)',
      isPlayer: true,
      color: this.config.playerColor,
      maxSpeed: 68,
      nitroMaxSpeed: 84,
      onCollision: (impact) => this.sound.playCollision(impact),
      onLapComplete: (car, completedLap) => this._handleLapComplete(car, completedLap),
    });
    playerPhysics.reset(playerSlot.sampleIdx, playerSlot.lat);

    const playerMesh = new CarMesh(this.config.playerColor, '#f8fafc');
    playerMesh.attachParticlesToScene(this.scene);
    playerMesh.updateVisuals(playerPhysics, 0.016);
    this.scene.add(playerMesh.group);

    this.playerEntry = { physics: playerPhysics, mesh: playerMesh, ai: null, remote: null };
    this.racers.push(this.playerEntry);
  }

  _spawnMultiplayerRacers(gridOrder, localId) {
    this._clearRacers();
    this.mode = 'MULTI';

    gridOrder.forEach((p, idx) => {
      const slot = this._getGridSlot(p.slotIndex ?? idx);
      if (p.id === localId) {
        const playerPhysics = new CarPhysics(this.track, {
          id: p.id,
          name: p.name,
          isPlayer: true,
          color: p.color,
          maxSpeed: 68,
          nitroMaxSpeed: 84,
          onCollision: (impact) => this.sound.playCollision(impact),
          onLapComplete: (car, completedLap) => this._handleLapComplete(car, completedLap),
        });
        playerPhysics.reset(slot.sampleIdx, slot.lat);

        const playerMesh = new CarMesh(p.color, '#f8fafc');
        playerMesh.attachParticlesToScene(this.scene);
        playerMesh.updateVisuals(playerPhysics, 0.016);
        this.scene.add(playerMesh.group);

        this.playerEntry = { physics: playerPhysics, mesh: playerMesh, ai: null, remote: null };
        this.racers.push(this.playerEntry);
      } else {
        const remote = new RemoteCar(this.track, p);
        remote.placeOnGrid(slot.sampleIdx, slot.lat);

        const mesh = new CarMesh(p.color, '#f8fafc');
        mesh.setNameTag(p.name, p.color);
        mesh.attachParticlesToScene(this.scene);
        mesh.updateVisuals(remote, 0.016);
        this.scene.add(mesh.group);

        const entry = { physics: remote, mesh, ai: null, remote };
        this.racers.push(entry);
        this.remoteMap.set(p.id, entry);
      }
    });
  }

  _bindEvents() {
    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys[e.code] = true;

      if (e.repeat) return;

      if (e.code === 'Escape') {
        if (this.state === 'RACING') this.pauseRace();
        else if (this.state === 'PAUSED') this.resumeRace();
      } else if (e.code === 'KeyC' && (this.state === 'RACING' || this.state === 'COUNTDOWN')) {
        this.cycleCamera();
      } else if (e.code === 'KeyM') {
        this.toggleMute();
      } else if (e.code === 'KeyR' && this.state === 'RACING') {
        this.playerEntry.physics.resetToTrack();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  setTouchControl(action, active) {
    if (action in this.touchControls) {
      this.touchControls[action] = Boolean(active);
    }
  }

  clearTouchControls() {
    for (const k of Object.keys(this.touchControls)) {
      this.touchControls[k] = false;
    }
  }

  setConfig(partial) {
    Object.assign(this.config, partial);
    if ((this.state === 'MENU' || this.state === 'LOBBY') && partial.playerColor) {
      this._spawnSingleplayerRacers();
    }
  }

  enterLobbyView() {
    this.state = 'LOBBY';
    this.clearTouchControls();
    this.sound.silenceContinuous();
    this.hud.setStartLights(false);
    this.track.setStartLights(0, false);
    this.hud.setScreen('LOBBY');
  }

  startRace() {
    this.sound.init();
    this.mp = null;
    this._spawnSingleplayerRacers();
    this._beginCountdown();
  }

  startMultiplayerRace({ totalLaps, gridOrder, localId, mp }) {
    this.sound.init();
    this.mp = mp;
    this.config.totalLaps = totalLaps;
    this._spawnMultiplayerRacers(gridOrder, localId);
    this._beginCountdown();
  }

  _beginCountdown() {
    this.clearTouchControls();
    this.hud.setTotalLaps(this.config.totalLaps);
    this.hud.setTotalRacers(this.racers.length);
    this.hud.setCameraLabel(this.cameraCtrl.getModeLabel());
    this.hud.setScreen('COUNTDOWN');
    this.state = 'COUNTDOWN';

    this.countdownTimer = 0;
    this.lastBeepStep = -1;
    this.goHideTimer = 0;
    this.syncAccum = 0;
    this.track.setStartLights(0, false);
    this.hud.setStartLights(true, 0, false, 'READY');
    this.cameraCtrl.snapToCar(this.playerEntry.physics);
  }

  applyRemoteStates(states) {
    if (this.mode !== 'MULTI' || !states) return;
    for (const [id, st] of Object.entries(states)) {
      const entry = this.remoteMap.get(id);
      if (entry && entry.remote) {
        entry.remote.applySnapshot(st);
      }
    }
    if (this.state === 'FINISHED' && this.playerEntry) {
      const standings = this._getStandings();
      const playerPos = standings.findIndex((c) => c.isPlayer) + 1;
      this.hud.showResults(standings, playerPos, this.playerEntry.physics, {
        isMulti: true,
        isHost: Boolean(this.mp && this.mp.isHost),
      });
    }
  }

  removeRemotePlayer(playerId) {
    const entry = this.remoteMap.get(playerId);
    if (!entry) return;
    this.scene.remove(entry.mesh.group);
    entry.mesh.detachParticlesFromScene(this.scene);
    this.remoteMap.delete(playerId);
    this.racers = this.racers.filter((r) => r !== entry);
    this.hud.setTotalRacers(this.racers.length);
  }

  pauseRace() {
    if (this.state !== 'RACING') return;
    this.state = 'PAUSED';
    this.clearTouchControls();
    if (this.mode === 'SINGLE') {
      this.sound.silenceContinuous();
    }
    this.hud.setScreen('PAUSED', { isMulti: this.mode === 'MULTI' });
  }

  resumeRace() {
    if (this.state !== 'PAUSED') return;
    this.state = 'RACING';
    this.hud.setScreen('RACING');
    this.lastFrameTime = performance.now();
  }

  returnToMenu() {
    this.state = 'MENU';
    this.mode = 'SINGLE';
    this.mp = null;
    this.clearTouchControls();
    this.sound.silenceContinuous();
    this.hud.setStartLights(false);
    this.track.setStartLights(0, false);
    this._spawnSingleplayerRacers();
    this.hud.setScreen('MENU');
  }

  cycleCamera() {
    const label = this.cameraCtrl.cycleMode();
    this.hud.setCameraLabel(label);
  }

  toggleMute() {
    const muted = this.sound.toggleMute();
    this.hud.setMuteState(muted);
  }

  _handleLapComplete(car, completedLap) {
    if (completedLap >= this.config.totalLaps) {
      car.finished = true;
      car.finishTime = car.totalTime;
      if (car.isPlayer && (this.state === 'RACING' || this.state === 'PAUSED')) {
        this.state = 'FINISHED';
        this.clearTouchControls();
        this.sound.silenceContinuous();
        this.sound.playFinishFanfare();
        this._sendLocalSnapshotNow();
        const standings = this._getStandings();
        const playerPos = standings.findIndex((c) => c.isPlayer) + 1;
        this.hud.showResults(standings, playerPos, car, {
          isMulti: this.mode === 'MULTI',
          isHost: Boolean(this.mp && this.mp.isHost),
        });
        this.hud.setScreen('FINISHED');
      }
    } else if (car.isPlayer) {
      const nextLap = completedLap + 1;
      this.sound.playBeep(740, 0.16, 0.22);
      if (nextLap === this.config.totalLaps) {
        this.hud.showToast('FINAL LAP!', 2200);
      } else {
        this.hud.showToast(`LAP ${nextLap} / ${this.config.totalLaps}`, 1800);
      }
    }
  }

  _getPlayerInput() {
    const t = this.touchControls;
    const throttle = (this.keys['KeyW'] || this.keys['ArrowUp'] || t.throttle) ? 1 : 0;
    const brake = (this.keys['KeyS'] || this.keys['ArrowDown'] || t.brake) ? 1 : 0;
    let steer = 0;
    if (this.keys['KeyA'] || this.keys['ArrowLeft'] || t.left) steer += 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight'] || t.right) steer -= 1;

    return {
      throttle,
      brake,
      steer,
      handbrake: Boolean(this.keys['Space'] || t.handbrake),
      nitro: Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || t.nitro),
    };
  }

  _sendLocalSnapshotNow() {
    if (this.mode !== 'MULTI' || !this.mp || !this.playerEntry) return;
    const p = this.playerEntry.physics;
    this.mp.sendLocalState({
      x: Math.round(p.x * 100) / 100,
      z: Math.round(p.z * 100) / 100,
      yaw: Math.round(p.yaw * 1000) / 1000,
      speed: Math.round(p.speed * 10) / 10,
      lateralSpeed: Math.round(p.lateralSpeed * 10) / 10,
      steerAngle: Math.round(p.steerAngle * 100) / 100,
      isBraking: p.isBraking,
      isNitro: p.isNitro,
      isDrifting: p.isDrifting,
      lap: p.lap,
      totalProgress: Math.round(p.totalProgress * 10) / 10,
      finished: p.finished,
      finishTime: p.finishTime,
    });
  }

  _resolveCarCollisions() {
    const minDist = 2.6;
    const minDistSq = minDist * minDist;

    for (let i = 0; i < this.racers.length; i++) {
      for (let j = i + 1; j < this.racers.length; j++) {
        const a = this.racers[i].physics;
        const b = this.racers[j].physics;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const distSq = dx * dx + dz * dz;

        if (distSq > 0.0001 && distSq < minDistSq) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = (minDist - dist) * 0.5;

          if (!a.isRemote) {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
          }
          if (!b.isRemote) {
            b.x += nx * overlap;
            b.z += nz * overlap;
          }

          const rvx = b.vx - a.vx;
          const rvz = b.vz - a.vz;
          const velAlongNormal = rvx * nx + rvz * nz;
          if (velAlongNormal < 0) {
            const impulse = -0.65 * velAlongNormal;
            if (!a.isRemote) {
              a.vx -= nx * impulse;
              a.vz -= nz * impulse;
            }
            if (!b.isRemote) {
              b.vx += nx * impulse;
              b.vz += nz * impulse;
            }

            if ((a.isPlayer || b.isPlayer) && Math.abs(velAlongNormal) > 3.5) {
              this.sound.playCollision(Math.abs(velAlongNormal));
            }
          }
        }
      }
    }
  }

  _getStandings() {
    return this.racers
      .map((r) => r.physics)
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishTime - b.finishTime;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.totalProgress - a.totalProgress;
      });
  }

  _updateSunTarget(car) {
    this.sunLight.position.set(car.x + 85, 130, car.z + 60);
    this.sunLight.target.position.set(car.x, 0, car.z);
  }

  _loop(now) {
    requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;

    if (this.state === 'MENU' || this.state === 'LOBBY') {
      const p = this.playerEntry.physics;
      this.cameraCtrl.updateMenuOrbit({ x: p.x, z: p.z }, dt);
      this._updateSunTarget(p);
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'PAUSED' && this.mode === 'SINGLE') {
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'COUNTDOWN') {
      this.countdownTimer += dt;
      const step = Math.floor(this.countdownTimer / 0.65);

      if (step < 5) {
        if (step !== this.lastBeepStep) {
          this.lastBeepStep = step;
          const lightsOn = step + 1;
          this.track.setStartLights(lightsOn, false);
          this.hud.setStartLights(true, lightsOn, false, lightsOn < 5 ? 'SET...' : 'HOLD!');
          this.sound.playBeep(440, 0.14, 0.22);
        }
      } else {
        this.state = 'RACING';
        this.goHideTimer = 0.9;
        this.track.setStartLights(5, true);
        this.hud.setStartLights(true, 5, true, 'GO!');
        this.sound.playBeep(880, 0.3, 0.3);
      }

      this.cameraCtrl.update(this.playerEntry.physics, dt);
      this._updateSunTarget(this.playerEntry.physics);
      const standings = this._getStandings();
      const playerPos = standings.findIndex((c) => c.isPlayer) + 1;
      this.hud.updateTelemetry(
        this.playerEntry.physics,
        playerPos,
        this.config.totalLaps,
        this.racers.map((r) => r.physics)
      );
      this.renderer.render(this.scene, this.camera);
      return;
    }

    if (this.state === 'RACING' || this.state === 'FINISHED' || (this.state === 'PAUSED' && this.mode === 'MULTI')) {
      if (this.goHideTimer > 0) {
        this.goHideTimer -= dt;
        if (this.goHideTimer <= 0) {
          this.hud.setStartLights(false);
          this.track.setStartLights(0, false);
        }
      }

      const allPhysics = this.racers.map((r) => r.physics);

      for (const entry of this.racers) {
        if (entry.remote) {
          entry.remote.update(dt);
        } else if (entry.physics.isPlayer) {
          const input = this.state === 'RACING'
            ? this._getPlayerInput()
            : { throttle: 0, brake: 0.4, steer: 0, handbrake: false, nitro: false };
          entry.physics.update(input, dt, true);
        } else if (entry.ai) {
          const input = entry.ai.computeInput(allPhysics, dt);
          entry.physics.update(input, dt, true);
        }
      }

      this._resolveCarCollisions();

      for (const entry of this.racers) {
        entry.mesh.updateVisuals(entry.physics, dt);
      }

      // 20 Hz multiplayer state sync
      if (this.mode === 'MULTI') {
        this.syncAccum += dt;
        if (this.syncAccum >= 0.05) {
          this.syncAccum = 0;
          this._sendLocalSnapshotNow();
        }
      }

      const player = this.playerEntry.physics;
      this.cameraCtrl.update(player, dt);
      this._updateSunTarget(player);
      this.sound.update(player, this.state === 'RACING');

      const standings = this._getStandings();
      const playerPos = standings.findIndex((c) => c.isPlayer) + 1;
      this.hud.updateTelemetry(player, playerPos, this.config.totalLaps, allPhysics);

      this.renderer.render(this.scene, this.camera);
    }
  }
}
