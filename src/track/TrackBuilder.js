import * as THREE from 'three';

export class TrackBuilder {
  constructor() {
    this.roadHalfWidth = 9.0;
    this.curbWidth = 1.6;
    this.barrierHalfWidth = 15.0;
    this.sampleCount = 420;
    this.samples = [];
    this.totalLength = 0;
    this.startLightMeshes = [];
    this.group = new THREE.Group();
    this.bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };

    this._buildCurve();
    this._buildGround();
    this._buildRoadRibbon();
    this._buildCurbs();
    this._buildBarriers();
    this._buildStartFinishGantry();
    this._buildGrandstandsAndPit();
    this._buildEnvironmentProps();
  }

  _buildCurve() {
    const controlPoints = [
      new THREE.Vector3(0, 0, 80),
      new THREE.Vector3(0, 0, -20),
      new THREE.Vector3(0, 0, -125),
      new THREE.Vector3(45, 0, -190),
      new THREE.Vector3(140, 0, -200),
      new THREE.Vector3(220, 0, -145),
      new THREE.Vector3(230, 0, -45),
      new THREE.Vector3(165, 0, 10),
      new THREE.Vector3(205, 0, 90),
      new THREE.Vector3(165, 0, 170),
      new THREE.Vector3(65, 0, 180),
      new THREE.Vector3(10, 0, 138),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
    const pts = this.curve.getSpacedPoints(this.sampleCount);
    // Remove duplicate closing point
    pts.pop();

    let accumLen = 0;
    for (let i = 0; i < this.sampleCount; i++) {
      const p = pts[i];
      const prev = pts[(i - 1 + this.sampleCount) % this.sampleCount];
      const next = pts[(i + 1) % this.sampleCount];

      if (i > 0) {
        accumLen += p.distanceTo(prev);
      }

      const tangent = new THREE.Vector3().subVectors(next, prev).normalize();
      const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

      // Estimate curvature via angle change between incoming and outgoing segments
      const v1 = new THREE.Vector3().subVectors(p, prev).normalize();
      const v2 = new THREE.Vector3().subVectors(next, p).normalize();
      const dot = THREE.MathUtils.clamp(v1.dot(v2), -1, 1);
      const segLen = Math.max(0.01, p.distanceTo(prev));
      const curvature = Math.acos(dot) / segLen;

      this.bounds.minX = Math.min(this.bounds.minX, p.x);
      this.bounds.maxX = Math.max(this.bounds.maxX, p.x);
      this.bounds.minZ = Math.min(this.bounds.minZ, p.z);
      this.bounds.maxZ = Math.max(this.bounds.maxZ, p.z);

      this.samples.push({
        index: i,
        pos: p.clone(),
        tangent,
        right,
        s: accumLen,
        curvature,
        yaw: Math.atan2(tangent.x, tangent.z),
      });
    }

    this.totalLength = accumLen + pts[0].distanceTo(pts[this.sampleCount - 1]);
  }

  _createAsphaltTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#262b33';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle asphalt grain
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const v = 32 + Math.floor(Math.random() * 28);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }

    // Subtle dark rubber racing grooves
    ctx.fillStyle = 'rgba(15, 18, 24, 0.25)';
    ctx.fillRect(140, 0, 48, 512);
    ctx.fillRect(324, 0, 48, 512);

    // Crisp white track edge lines
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(14, 0, 12, 512);
    ctx.fillRect(486, 0, 12, 512);

    // Subtle dashed center reference line
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    for (let y = 0; y < 512; y += 64) {
      ctx.fillRect(253, y + 10, 6, 30);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 8;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createGrassTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#3b6e3f';
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const g = 92 + Math.floor(Math.random() * 36);
      ctx.fillStyle = `rgb(48, ${g}, 52)`;
      ctx.fillRect(x, y, 2, 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(90, 90);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createCurbTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const stripes = 4;
    const h = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f8fafc';
      ctx.fillRect(0, i * h, 64, h);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _createCheckeredTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const cols = 16;
    const rows = 4;
    const cw = 256 / cols;
    const ch = 64 / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#111827';
        ctx.fillRect(c * cw, r * ch, cw, ch);
      }
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  _buildGround() {
    const groundGeo = new THREE.PlaneGeometry(1800, 1800);
    const groundMat = new THREE.MeshStandardMaterial({
      map: this._createGrassTexture(),
      roughness: 0.95,
      metalness: 0.0,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(110, -0.05, 0);
    ground.receiveShadow = true;
    this.group.add(ground);
  }

  _buildRibbonGeometry(innerOffset, outerOffset, yHeight, uvScaleV = 0.08) {
    const N = this.sampleCount;
    const positions = [];
    const normals = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i <= N; i++) {
      const s = this.samples[i % N];
      const dist = i === N ? this.totalLength : s.s;

      const pInner = s.pos.clone().addScaledVector(s.right, innerOffset);
      const pOuter = s.pos.clone().addScaledVector(s.right, outerOffset);

      positions.push(pInner.x, yHeight, pInner.z);
      positions.push(pOuter.x, yHeight, pOuter.z);

      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, dist * uvScaleV, 1, dist * uvScaleV);

      if (i < N) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    return geo;
  }

  _buildRoadRibbon() {
    const roadGeo = this._buildRibbonGeometry(-this.roadHalfWidth, this.roadHalfWidth, 0.02, 0.07);
    const roadMat = new THREE.MeshStandardMaterial({
      map: this._createAsphaltTexture(),
      roughness: 0.82,
      metalness: 0.05,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);

    // Checkered Start/Finish Line at sample 0
    const s0 = this.samples[0];
    const lineGeo = new THREE.PlaneGeometry(this.roadHalfWidth * 2, 4.2);
    const lineMat = new THREE.MeshStandardMaterial({
      map: this._createCheckeredTexture(),
      roughness: 0.6,
    });
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.rotation.z = -s0.yaw;
    lineMesh.position.set(s0.pos.x, 0.04, s0.pos.z);
    lineMesh.receiveShadow = true;
    this.group.add(lineMesh);
  }

  _buildCurbs() {
    const curbTex = this._createCurbTexture();
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.75,
    });

    const leftCurbGeo = this._buildRibbonGeometry(
      -this.roadHalfWidth - this.curbWidth,
      -this.roadHalfWidth,
      0.045,
      0.15
    );
    const rightCurbGeo = this._buildRibbonGeometry(
      this.roadHalfWidth,
      this.roadHalfWidth + this.curbWidth,
      0.045,
      0.15
    );

    const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
    const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
    leftCurb.receiveShadow = true;
    rightCurb.receiveShadow = true;
    this.group.add(leftCurb, rightCurb);
  }

  _buildWallRibbon(offset, height, thickness, material) {
    const N = this.sampleCount;
    const positions = [];
    const indices = [];

    const inner = offset - thickness / 2;
    const outer = offset + thickness / 2;

    for (let i = 0; i <= N; i++) {
      const s = this.samples[i % N];
      const pi = s.pos.clone().addScaledVector(s.right, inner);
      const po = s.pos.clone().addScaledVector(s.right, outer);

      // 4 verts per slice: inner-bottom, inner-top, outer-top, outer-bottom
      positions.push(
        pi.x, 0, pi.z,
        pi.x, height, pi.z,
        po.x, height, po.z,
        po.x, 0, po.z
      );

      if (i < N) {
        const a = i * 4;
        const b = (i + 1) * 4;
        // Inner face
        indices.push(a, a + 1, b, a + 1, b + 1, b);
        // Top face
        indices.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1);
        // Outer face
        indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildBarriers() {
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.55,
      metalness: 0.25,
    });
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.45,
      metalness: 0.2,
    });

    const leftWall = this._buildWallRibbon(-this.barrierHalfWidth, 1.35, 0.55, wallMat);
    const rightWall = this._buildWallRibbon(this.barrierHalfWidth, 1.35, 0.55, wallMat);
    const leftTop = this._buildWallRibbon(-this.barrierHalfWidth, 1.5, 0.62, stripeMat);
    const rightTop = this._buildWallRibbon(this.barrierHalfWidth, 1.5, 0.62, stripeMat);

    this.group.add(leftWall, rightWall, leftTop, rightTop);
  }

  _buildStartFinishGantry() {
    const s0 = this.samples[0];
    const gantry = new THREE.Group();
    gantry.position.copy(s0.pos);
    gantry.rotation.y = s0.yaw;

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.35 });
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.4 });
    const bannerMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.4 });

    const span = this.roadHalfWidth * 2 + 5;
    const pillarGeo = new THREE.BoxGeometry(1.4, 9.5, 1.4);
    const leftPillar = new THREE.Mesh(pillarGeo, pillarMat);
    leftPillar.position.set(-span / 2, 4.75, 0);
    leftPillar.castShadow = true;

    const rightPillar = new THREE.Mesh(pillarGeo, pillarMat);
    rightPillar.position.set(span / 2, 4.75, 0);
    rightPillar.castShadow = true;

    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 2, 2.2, 2.0), beamMat);
    beam.position.set(0, 9.2, 0);
    beam.castShadow = true;

    const accentStrip = new THREE.Mesh(new THREE.BoxGeometry(span + 1.6, 0.35, 2.1), bannerMat);
    accentStrip.position.set(0, 10.2, 0);

    gantry.add(leftPillar, rightPillar, beam, accentStrip);

    // 5 Start Lights visible from behind the starting grid
    const bulbGeo = new THREE.SphereGeometry(0.45, 16, 16);
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        emissive: 0x000000,
        emissiveIntensity: 0,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(bulbGeo, mat);
      bulb.position.set((i - 2) * 1.8, 7.6, -1.05);
      gantry.add(bulb);
      this.startLightMeshes.push(bulb);
    }

    this.group.add(gantry);
  }

  setStartLights(redCount, isGreen = false) {
    for (let i = 0; i < this.startLightMeshes.length; i++) {
      const mat = this.startLightMeshes[i].material;
      if (isGreen) {
        mat.color.setHex(0x22c55e);
        mat.emissive.setHex(0x22c55e);
        mat.emissiveIntensity = 2.2;
      } else if (i < redCount) {
        mat.color.setHex(0xef4444);
        mat.emissive.setHex(0xef4444);
        mat.emissiveIntensity = 2.2;
      } else {
        mat.color.setHex(0x1e293b);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
  }

  _buildGrandstandsAndPit() {
    // Place grandstands along the main straight (samples near index 0..50)
    const buildStand = (sampleIdx, sideSign, length = 46) => {
      const s = this.samples[sampleIdx % this.sampleCount];
      const stand = new THREE.Group();
      const offset = sideSign * (this.barrierHalfWidth + 11);
      stand.position.copy(s.pos).addScaledVector(s.right, offset);
      stand.rotation.y = s.yaw;

      const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
      const seatColors = [0xdc2626, 0x2563eb, 0xf8fafc, 0x0f172a];

      for (let tier = 0; tier < 5; tier++) {
        const tierMesh = new THREE.Mesh(
          new THREE.BoxGeometry(2.2, 1.1, length),
          new THREE.MeshStandardMaterial({ color: seatColors[tier % seatColors.length], roughness: 0.7 })
        );
        tierMesh.position.set(sideSign * (tier * 1.9 - 3.5), 0.7 + tier * 1.15, 0);
        tierMesh.castShadow = true;
        tierMesh.receiveShadow = true;
        stand.add(tierMesh);
      }

      // Canopy roof
      const roof = new THREE.Mesh(new THREE.BoxGeometry(12, 0.5, length + 2), concreteMat);
      roof.position.set(sideSign * 1.5, 9.5, 0);
      roof.castShadow = true;
      stand.add(roof);

      this.group.add(stand);
    };

    buildStand(10, -1, 56);
    buildStand(36, -1, 56);
    buildStand(18, 1, 50);

    // Pit building on inner side of main straight
    const pitS = this.samples[395];
    const pit = new THREE.Group();
    pit.position.copy(pitS.pos).addScaledVector(pitS.right, this.barrierHalfWidth + 13);
    pit.rotation.y = pitS.yaw;
    const pitBody = new THREE.Mesh(
      new THREE.BoxGeometry(14, 7.5, 58),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 })
    );
    pitBody.position.y = 3.75;
    pitBody.castShadow = true;
    pitBody.receiveShadow = true;

    const pitAccent = new THREE.Mesh(
      new THREE.BoxGeometry(14.4, 1.2, 58.2),
      new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.4 })
    );
    pitAccent.position.y = 7.1;

    pit.add(pitBody, pitAccent);
    this.group.add(pit);
  }

  _buildEnvironmentProps() {
    // Trackside light poles
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.35 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 0.4 });
    const poleGeo = new THREE.CylinderGeometry(0.18, 0.24, 10, 6);
    const armGeo = new THREE.BoxGeometry(3.2, 0.22, 0.25);
    const lampGeo = new THREE.BoxGeometry(1.2, 0.25, 0.6);

    for (let i = 0; i < this.sampleCount; i += 14) {
      const s = this.samples[i];
      const side = (i / 14) % 2 === 0 ? 1 : -1;
      const poleGroup = new THREE.Group();
      poleGroup.position.copy(s.pos).addScaledVector(s.right, side * (this.barrierHalfWidth + 2.2));
      poleGroup.rotation.y = s.yaw;

      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.y = 5;
      const arm = new THREE.Mesh(armGeo, poleMat);
      arm.position.set(-side * 1.4, 9.8, 0);
      const lamp = new THREE.Mesh(lampGeo, lampMat);
      lamp.position.set(-side * 2.6, 9.65, 0);

      poleGroup.add(pole, arm, lamp);
      this.group.add(poleGroup);
    }

    // Modern city skyline towers in the background (outer ring)
    const buildingColors = [0x94a3b8, 0x64748b, 0x475569, 0x334155, 0xcbd5e1];
    const center = new THREE.Vector3(115, 0, -10);
    for (let i = 0; i < 42; i++) {
      const angle = (i / 42) * Math.PI * 2;
      const radius = 310 + (i % 5) * 32;
      const x = center.x + Math.cos(angle) * radius;
      const z = center.z + Math.sin(angle) * radius;
      const w = 18 + (i * 7) % 24;
      const d = 18 + (i * 11) % 24;
      const h = 38 + ((i * 29) % 95);

      const bldg = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color: buildingColors[i % buildingColors.length],
          roughness: 0.55,
          metalness: 0.35,
        })
      );
      bldg.position.set(x, h / 2, z);
      this.group.add(bldg);
    }

    // Stylized trees outside the barriers
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.9 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6f3e, roughness: 0.85 });
    const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 3.2, 6);
    const crownGeo = new THREE.ConeGeometry(2.6, 6.5, 7);

    for (let i = 5; i < this.sampleCount; i += 7) {
      const s = this.samples[i];
      const side = i % 2 === 0 ? 1 : -1;
      const dist = this.barrierHalfWidth + 18 + ((i * 13) % 22);
      const pos = s.pos.clone().addScaledVector(s.right, side * dist);

      // Avoid placing trees too close to another segment of track
      const proj = this.projectPoint(pos.x, pos.z);
      if (Math.abs(proj.lateral) < this.barrierHalfWidth + 8) continue;

      const tree = new THREE.Group();
      tree.position.copy(pos);
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1.6;
      const crown = new THREE.Mesh(crownGeo, leafMat);
      crown.position.y = 5.4;
      crown.castShadow = true;
      tree.add(trunk, crown);
      this.group.add(tree);
    }
  }

  getSample(index) {
    const N = this.sampleCount;
    return this.samples[((index % N) + N) % N];
  }

  getSampleAtDistance(s) {
    const wrapped = ((s % this.totalLength) + this.totalLength) % this.totalLength;
    const approxIdx = Math.floor((wrapped / this.totalLength) * this.sampleCount) % this.sampleCount;
    return this.samples[approxIdx];
  }

  /**
   * Projects world (x, z) onto the nearest track sample.
   * Uses a local window when hintIndex is provided for O(1) performance.
   */
  projectPoint(x, z, hintIndex = -1) {
    const N = this.sampleCount;
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex >= 0) {
      const windowSize = 24;
      for (let offset = -windowSize; offset <= windowSize; offset++) {
        const idx = ((hintIndex + offset) % N + N) % N;
        const p = this.samples[idx].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
      // Fallback to full scan if car jumped far away
      if (bestDistSq > 900) {
        return this.projectPoint(x, z, -1);
      }
    } else {
      for (let i = 0; i < N; i++) {
        const p = this.samples[i].pos;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
    }

    const s = this.samples[bestIdx];
    const relX = x - s.pos.x;
    const relZ = z - s.pos.z;
    const lateral = relX * s.right.x + relZ * s.right.z;
    const along = relX * s.tangent.x + relZ * s.tangent.z;

    return {
      index: bestIdx,
      sample: s,
      lateral,
      s: ((s.s + along) % this.totalLength + this.totalLength) % this.totalLength,
    };
  }
}
