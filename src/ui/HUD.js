export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const cs = Math.floor((seconds * 100) % 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export class HUD {
  constructor() {
    this.elHud = document.getElementById('hud');
    this.elMenu = document.getElementById('menu-overlay');
    this.elLobby = document.getElementById('lobby-overlay');
    this.elPause = document.getElementById('pause-overlay');
    this.elResults = document.getElementById('results-overlay');

    this.elPos = document.getElementById('hud-pos');
    this.elTotalRacers = document.getElementById('hud-total-racers');
    this.elLap = document.getElementById('hud-lap');
    this.elTotalLaps = document.getElementById('hud-total-laps');
    this.elLapTime = document.getElementById('hud-lap-time');
    this.elBestTime = document.getElementById('hud-best-time');

    this.elSpeed = document.getElementById('hud-speed');
    this.elGear = document.getElementById('hud-gear');
    this.elRpmFill = document.getElementById('hud-rpm-fill');
    this.elNitroFill = document.getElementById('hud-nitro-fill');
    this.elDrift = document.getElementById('drift-indicator');

    this.elStartLights = document.getElementById('start-lights');
    this.elLightBulbs = Array.from(document.querySelectorAll('#start-lights .light-bulb'));
    this.elCountdownText = document.getElementById('countdown-text');
    this.elWrongWay = document.getElementById('wrong-way');
    this.elToast = document.getElementById('toast-banner');

    this.elBtnCamera = document.getElementById('btn-camera');
    this.elBtnMute = document.getElementById('btn-mute');

    // Lobby elements
    this.elLobbyCode = document.getElementById('lobby-code');
    this.elLobbyCount = document.getElementById('lobby-count');
    this.elLobbyPlayers = document.getElementById('lobby-players');
    this.elLobbyHint = document.getElementById('lobby-hint');
    this.elLobbyStart = document.getElementById('btn-lobby-start');
    this.elLobbyLapBtns = Array.from(document.querySelectorAll('#lobby-laps-selector button'));

    // Pause / Results elements
    this.elPauseRestart = document.getElementById('btn-pause-restart');
    this.elPauseMenu = document.getElementById('btn-pause-menu');
    this.elResultsHeadline = document.getElementById('results-headline');
    this.elResTotalTime = document.getElementById('res-total-time');
    this.elResBestLap = document.getElementById('res-best-lap');
    this.elStandingsBody = document.getElementById('standings-body');
    this.elResultsGuestWait = document.getElementById('results-guest-wait');
    this.elBtnRaceAgain = document.getElementById('btn-race-again');
    this.elBtnResultsMenu = document.getElementById('btn-results-menu');

    this.minimapCanvas = document.getElementById('minimap-canvas');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    this.minimapTransform = null;
    this.toastTimer = null;
  }

  initMinimap(track) {
    const pad = 18;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const spanX = Math.max(1, track.bounds.maxX - track.bounds.minX);
    const spanZ = Math.max(1, track.bounds.maxZ - track.bounds.minZ);
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const offsetX = (w - spanX * scale) * 0.5 - track.bounds.minX * scale;
    const offsetZ = (h - spanZ * scale) * 0.5 - track.bounds.minZ * scale;

    this.minimapTransform = { scale, offsetX, offsetZ };
    this.track = track;
  }

  _toMinimap(x, z) {
    const t = this.minimapTransform;
    return {
      mx: x * t.scale + t.offsetX,
      my: z * t.scale + t.offsetZ,
    };
  }

  drawMinimap(racers) {
    if (!this.track || !this.minimapTransform) return;
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.beginPath();
    for (let i = 0; i < this.track.samples.length; i += 2) {
      const p = this.track.samples[i].pos;
      const { mx, my } = this._toMinimap(p.x, p.z);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#94a3b8';
    ctx.stroke();

    const s0 = this.track.samples[0].pos;
    const startPt = this._toMinimap(s0.x, s0.z);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(startPt.mx - 4, startPt.my - 4, 8, 8);

    for (const r of racers) {
      if (r.isPlayer) continue;
      const { mx, my } = this._toMinimap(r.x, r.z);
      ctx.beginPath();
      ctx.arc(mx, my, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = r.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();
    }

    const player = racers.find((r) => r.isPlayer);
    if (player) {
      const { mx, my } = this._toMinimap(player.x, player.z);
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#06b6d4';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
  }

  setScreen(state, opts = {}) {
    this.elMenu.classList.toggle('visible', state === 'MENU');
    this.elLobby.classList.toggle('visible', state === 'LOBBY');
    this.elPause.classList.toggle('visible', state === 'PAUSED');
    this.elResults.classList.toggle('visible', state === 'FINISHED');
    this.elHud.classList.toggle('hidden', state === 'MENU' || state === 'LOBBY');

    if (state === 'PAUSED') {
      this.elPauseRestart.classList.toggle('hidden', Boolean(opts.isMulti));
      this.elPauseMenu.textContent = opts.isMulti ? '離開房間' : '返回主選單';
    }
  }

  updateLobby(lobby, isHost, localId) {
    this.elLobbyCode.textContent = lobby.roomCode || '----';
    this.elLobbyCount.textContent = `${lobby.players.length} / ${lobby.maxPlayers}`;

    // Sync laps selector
    this.elLobbyLapBtns.forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.value) === lobby.totalLaps);
      btn.disabled = !isHost;
    });

    // Render players
    this.elLobbyPlayers.innerHTML = '';
    lobby.players.forEach((p) => {
      const li = document.createElement('li');
      if (p.id === localId) li.classList.add('is-me');
      li.innerHTML = `
        <span class="roster-name">
          <span class="color-dot" style="background:${p.color}"></span>
          <span>${this._escapeHtml(p.name)}${p.id === localId ? '（你）' : ''}</span>
        </span>
        ${p.isHost ? '<span class="role-badge">房主</span>' : '<span style="font-size:12px;color:#94a3b8;">準備就緒</span>'}
      `;
      this.elLobbyPlayers.appendChild(li);
    });

    const count = lobby.players.length;
    const minP = lobby.minPlayers || 2;

    if (isHost) {
      this.elLobbyStart.classList.remove('hidden');
      const ready = count >= minP;
      this.elLobbyStart.disabled = !ready;
      this.elLobbyStart.textContent = ready
        ? `開始多人競賽 (${count}/${lobby.maxPlayers})`
        : `至少需要 ${minP} 位玩家才能開始 (${count}/${lobby.maxPlayers})`;
      this.elLobbyHint.textContent = ready
        ? '人數已達標！房主隨時可以按下「開始多人競賽」。'
        : `目前僅有 ${count} 人，請複製邀請連結或房號給朋友加入！`;
    } else {
      this.elLobbyStart.classList.add('hidden');
      this.elLobbyHint.textContent = count >= minP
        ? '人數已達標，等待房主按下開始比賽...'
        : `目前 ${count} 人，至少需要 ${minP} 位玩家才會開賽...`;
    }
  }

  _escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  setTotalLaps(laps) {
    this.elTotalLaps.textContent = String(laps);
  }

  setTotalRacers(count) {
    this.elTotalRacers.textContent = String(count);
  }

  setCameraLabel(label) {
    this.elBtnCamera.textContent = label;
  }

  setMuteState(muted) {
    this.elBtnMute.textContent = muted ? '音效: 關' : '音效: 開';
  }

  setStartLights(visible, redCount = 0, isGreen = false, text = '') {
    this.elStartLights.classList.toggle('hidden', !visible);
    this.elLightBulbs.forEach((bulb, idx) => {
      bulb.classList.remove('red', 'green');
      if (isGreen) {
        bulb.classList.add('green');
      } else if (idx < redCount) {
        bulb.classList.add('red');
      }
    });
    this.elCountdownText.textContent = text;
  }

  showToast(message, durationMs = 2000) {
    this.elToast.textContent = message;
    this.elToast.classList.remove('hidden');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.elToast.classList.add('hidden');
    }, durationMs);
  }

  updateTelemetry(player, position, totalLaps, allRacers) {
    this.elPos.textContent = String(position);
    this.elLap.textContent = String(Math.min(player.lap, totalLaps));
    this.elLapTime.textContent = formatTime(player.lapTime);
    this.elBestTime.textContent = formatTime(player.bestLapTime);

    const { gear, rpm } = player.getGearAndRpm();
    this.elSpeed.textContent = String(player.getSpeedKmh());
    this.elGear.textContent = gear;
    this.elRpmFill.style.width = `${Math.round(rpm * 100)}%`;
    this.elNitroFill.style.width = `${Math.round(player.nitro)}%`;

    this.elDrift.classList.toggle('active', player.isDrifting && Math.abs(player.speed) > 15);
    this.elWrongWay.classList.toggle('hidden', !player.wrongWay);

    this.drawMinimap(allRacers);
  }

  showResults(standings, playerPos, playerCar, opts = {}) {
    const titles = ['冠軍！', '亞軍！', '季軍！', '完賽！'];
    this.elResultsHeadline.textContent = `第 ${playerPos} 名 — ${titles[Math.min(playerPos - 1, 3)]}`;
    this.elResTotalTime.textContent = formatTime(playerCar.finishTime || playerCar.totalTime);
    this.elResBestLap.textContent = formatTime(playerCar.bestLapTime);

    this.elStandingsBody.innerHTML = '';
    standings.forEach((car, idx) => {
      const tr = document.createElement('tr');
      if (car.isPlayer) tr.className = 'player-row';
      const status = car.finished ? formatTime(car.finishTime) : `第 ${car.lap} 圈進行中`;
      tr.innerHTML = `
        <td>#${idx + 1}</td>
        <td><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${car.color};margin-right:8px;"></span>${this._escapeHtml(car.name)}</td>
        <td class="mono">${status}</td>
      `;
      this.elStandingsBody.appendChild(tr);
    });

    if (opts.isMulti) {
      this.elBtnResultsMenu.textContent = '離開房間';
      if (opts.isHost) {
        this.elBtnRaceAgain.classList.remove('hidden');
        this.elBtnRaceAgain.textContent = '帶全員回大廳（開下一局）';
        this.elResultsGuestWait.classList.add('hidden');
      } else {
        this.elBtnRaceAgain.classList.add('hidden');
        this.elResultsGuestWait.classList.remove('hidden');
      }
    } else {
      this.elBtnRaceAgain.classList.remove('hidden');
      this.elBtnRaceAgain.textContent = '再玩一場';
      this.elBtnResultsMenu.textContent = '返回主選單';
      this.elResultsGuestWait.classList.add('hidden');
    }
  }
}
