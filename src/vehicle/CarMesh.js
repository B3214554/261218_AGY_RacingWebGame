import * as THREE from 'three';

export class CarMesh {
  constructor(colorHex = '#e11d48', accentHex = '#f8fafc') {
    this.group = new THREE.Group();
    this.bodyGroup = new THREE.Group();
    this.group.add(this.bodyGroup);

    this.frontWheelPivots = [];
    this.wheelMeshes = [];
    this.brakeLights = [];
    this.nitroFlames = [];
    this.smokeParticles = [];
    this.smokeSpawnTimer = 0;
    this.nameTagSprite = null;

    this._buildCar(colorHex, accentHex);
    this._initSmokePool();
  }

  setNameTag(text, accentColor = '#06b6d4') {
    if (this.nameTagSprite) {
      this.group.remove(this.nameTagSprite);
      this.nameTagSprite.material.map.dispose();
      this.nameTagSprite.material.dispose();
      this.nameTagSprite = null;
    }
    if (!text) return;

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(12, 10, 232, 44, 14);
    ctx.fill();

    ctx.strokeStyle = accentColor;
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px "Segoe UI", "Microsoft JhengHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 14), 128, 33);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(0, 2.35, 0);
    sprite.scale.set(3.4, 0.85, 1);
    sprite.renderOrder = 10;
    this.group.add(sprite);
    this.nameTagSprite = sprite;
  }

  _buildCar(colorHex, accentHex) {
    const paintMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(colorHex),
      metalness: 0.45,
      roughness: 0.25,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.3,
      roughness: 0.5,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      metalness: 0.25,
      roughness: 0.3,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.85,
      roughness: 0.1,
    });

    // Lower chassis
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.48, 4.4), paintMat);
    chassis.position.set(0, 0.5, 0);
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    this.bodyGroup.add(chassis);

    // Racing center stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.50, 4.35), accentMat);
    stripe.position.set(0, 0.51, 0);
    this.bodyGroup.add(stripe);

    // Sculpted nose cone (+Z)
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.34, 1.0), paintMat);
    nose.position.set(0, 0.41, 2.05);
    nose.rotation.x = 0.14;
    nose.castShadow = true;
    this.bodyGroup.add(nose);

    // Front carbon splitter
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.08, 0.55), carbonMat);
    splitter.position.set(0, 0.22, 2.38);
    this.bodyGroup.add(splitter);

    // Cockpit cabin
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.46, 1.85), glassMat);
    cabin.position.set(0, 0.92, -0.15);
    cabin.castShadow = true;
    this.bodyGroup.add(cabin);

    // Roof cap
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.1, 1.15), paintMat);
    roof.position.set(0, 1.16, -0.2);
    this.bodyGroup.add(roof);

    // Side pods
    const sideGeo = new THREE.BoxGeometry(0.24, 0.34, 2.2);
    const leftPod = new THREE.Mesh(sideGeo, carbonMat);
    leftPod.position.set(1.04, 0.38, 0);
    const rightPod = new THREE.Mesh(sideGeo, carbonMat);
    rightPod.position.set(-1.04, 0.38, 0);
    this.bodyGroup.add(leftPod, rightPod);

    // Rear GT Wing
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 0.42), carbonMat);
    wingBlade.position.set(0, 1.2, -2.02);
    wingBlade.rotation.x = 0.12;
    wingBlade.castShadow = true;

    const strutGeo = new THREE.BoxGeometry(0.08, 0.5, 0.25);
    const strutL = new THREE.Mesh(strutGeo, carbonMat);
    strutL.position.set(0.55, 0.94, -2.0);
    const strutR = new THREE.Mesh(strutGeo, carbonMat);
    strutR.position.set(-0.55, 0.94, -2.0);

    const endPlateGeo = new THREE.BoxGeometry(0.06, 0.32, 0.52);
    const plateL = new THREE.Mesh(endPlateGeo, paintMat);
    plateL.position.set(1.04, 1.18, -2.02);
    const plateR = new THREE.Mesh(endPlateGeo, paintMat);
    plateR.position.set(-1.04, 1.18, -2.02);

    this.bodyGroup.add(wingBlade, strutL, strutR, plateL, plateR);

    // Headlights (+Z)
    const headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xe0f2fe,
      emissiveIntensity: 1.5,
    });
    const headGeo = new THREE.BoxGeometry(0.42, 0.12, 0.12);
    const headL = new THREE.Mesh(headGeo, headMat);
    headL.position.set(0.62, 0.54, 2.38);
    const headR = new THREE.Mesh(headGeo, headMat);
    headR.position.set(-0.62, 0.54, 2.38);
    this.bodyGroup.add(headL, headR);

    // Brake / Tail Lights (-Z)
    const brakeGeo = new THREE.BoxGeometry(0.48, 0.14, 0.1);
    for (const sx of [-0.62, 0.62]) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x991b1b,
        emissive: 0xef4444,
        emissiveIntensity: 0.4,
      });
      const tail = new THREE.Mesh(brakeGeo, mat);
      tail.position.set(sx, 0.58, -2.2);
      this.bodyGroup.add(tail);
      this.brakeLights.push(mat);
    }

    // Dual Nitro Exhaust Flames (-Z)
    const flameGeo = new THREE.ConeGeometry(0.18, 1.35, 8);
    flameGeo.rotateX(-Math.PI / 2);
    for (const sx of [-0.42, 0.42]) {
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.85,
      });
      const flame = new THREE.Mesh(flameGeo, flameMat);
      flame.position.set(sx, 0.34, -2.8);
      flame.visible = false;
      this.bodyGroup.add(flame);
      this.nitroFlames.push(flame);
    }

    // 4 Wheels
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.85 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.8, roughness: 0.2 });
    const wheelPositions = [
      { x: 1.04, y: 0.36, z: 1.38, front: true },
      { x: -1.04, y: 0.36, z: 1.38, front: true },
      { x: 1.08, y: 0.38, z: -1.35, front: false },
      { x: -1.08, y: 0.38, z: -1.35, front: false },
    ];

    for (const wp of wheelPositions) {
      const pivot = new THREE.Group();
      pivot.position.set(wp.x, wp.y, wp.z);

      const radius = wp.front ? 0.36 : 0.38;
      const width = wp.front ? 0.32 : 0.38;

      const wheelGroup = new THREE.Group();
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 16), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = true;

      const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 10), rimMat);
      rim.rotation.z = Math.PI / 2;

      wheelGroup.add(tire, rim);
      pivot.add(wheelGroup);
      this.group.add(pivot);

      this.wheelMeshes.push(wheelGroup);
      if (wp.front) {
        this.frontWheelPivots.push(pivot);
      }
    }
  }

  _initSmokePool() {
    const geo = new THREE.SphereGeometry(0.28, 6, 6);
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.smokeParticles.push({
        mesh,
        life: 0,
        maxLife: 0.45,
        vy: 1.2,
      });
    }
  }

  attachParticlesToScene(scene) {
    for (const p of this.smokeParticles) {
      scene.add(p.mesh);
    }
  }

  detachParticlesFromScene(scene) {
    for (const p of this.smokeParticles) {
      scene.remove(p.mesh);
    }
  }

  updateVisuals(physics, dt) {
    this.group.position.set(physics.x, 0, physics.z);
    this.group.rotation.y = physics.yaw;

    // Suspension body roll & pitch
    const targetRoll = THREE.MathUtils.clamp(-physics.lateralSpeed * 0.012 - physics.steerAngle * (physics.speed / 65) * 0.08, -0.11, 0.11);
    const targetPitch = THREE.MathUtils.clamp((physics.isBraking ? 0.045 : 0) - (physics.isNitro ? 0.035 : 0), -0.05, 0.06);
    this.bodyGroup.rotation.z = THREE.MathUtils.lerp(this.bodyGroup.rotation.z, targetRoll, Math.min(1, dt * 10));
    this.bodyGroup.rotation.x = THREE.MathUtils.lerp(this.bodyGroup.rotation.x, targetPitch, Math.min(1, dt * 10));

    // Wheel spin & steering
    const wheelSpin = physics.speed * dt * 2.6;
    for (const w of this.wheelMeshes) {
      w.rotation.x += wheelSpin;
    }
    for (const pivot of this.frontWheelPivots) {
      pivot.rotation.y = physics.steerAngle * 0.55;
    }

    // Brake lights
    const brakeIntensity = physics.isBraking ? 2.6 : 0.4;
    for (const mat of this.brakeLights) {
      mat.emissiveIntensity = brakeIntensity;
    }

    // Nitro exhaust flames
    for (const flame of this.nitroFlames) {
      flame.visible = physics.isNitro;
      if (physics.isNitro) {
        const flicker = 0.85 + Math.random() * 0.45;
        flame.scale.set(1, 1, flicker);
      }
    }

    // Drift smoke particles
    this.smokeSpawnTimer -= dt;
    if (physics.isDrifting && Math.abs(physics.speed) > 16 && this.smokeSpawnTimer <= 0) {
      this.smokeSpawnTimer = 0.045;
      const rearOffsets = [-0.95, 0.95];
      for (const ox of rearOffsets) {
        const slot = this.smokeParticles.find((p) => p.life <= 0);
        if (!slot) break;
        const sin = Math.sin(physics.yaw);
        const cos = Math.cos(physics.yaw);
        const wx = physics.x + cos * ox - sin * 1.6;
        const wz = physics.z - sin * ox - cos * 1.6;
        slot.life = slot.maxLife;
        slot.mesh.position.set(wx, 0.25, wz);
        slot.mesh.scale.setScalar(0.6);
        slot.mesh.visible = true;
      }
    }

    for (const p of this.smokeParticles) {
      if (p.life > 0) {
        p.life -= dt;
        const t = 1 - Math.max(0, p.life / p.maxLife);
        p.mesh.position.y += p.vy * dt;
        p.mesh.scale.setScalar(0.6 + t * 2.0);
        p.mesh.material.opacity = (1 - t) * 0.42;
        if (p.life <= 0) {
          p.mesh.visible = false;
        }
      }
    }
  }
}
