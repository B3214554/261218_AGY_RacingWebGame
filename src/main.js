import { HUD } from './ui/HUD.js';
import { GameEngine } from './game/GameEngine.js';
import { MultiplayerManager } from './net/MultiplayerManager.js';

const container = document.getElementById('game-container');
const hud = new HUD();
const engine = new GameEngine(container, hud);

let selectedColor = '#e11d48';
let selectedLaps = 3;

const elMpStatus = document.getElementById('mp-status');
const elMpNickname = document.getElementById('mp-nickname');
const elMpRoomCode = document.getElementById('mp-room-code');
const elBtnCreateRoom = document.getElementById('btn-create-room');
const elBtnJoinRoom = document.getElementById('btn-join-room');
const elBtnCopyLink = document.getElementById('btn-copy-link');

function showMpStatus(message, isError = false) {
  elMpStatus.textContent = message;
  elMpStatus.classList.toggle('error', isError);
  elMpStatus.classList.remove('hidden');
}

function clearMpStatus() {
  elMpStatus.classList.add('hidden');
}

function getNickname() {
  const val = elMpNickname.value.trim();
  if (val) {
    try { localStorage.setItem('apex3d_nickname', val); } catch (_) {}
    return val;
  }
  return `車手${Math.floor(100 + Math.random() * 900)}`;
}

// Restore saved nickname if present
try {
  const savedName = localStorage.getItem('apex3d_nickname');
  if (savedName) elMpNickname.value = savedName;
} catch (_) {}

// Multiplayer manager
const mp = new MultiplayerManager({
  onLobbyUpdate: (lobby) => {
    hud.updateLobby(lobby, mp.isHost, mp.localId);
  },
  onRaceStart: (payload) => {
    engine.startMultiplayerRace({
      totalLaps: payload.totalLaps,
      gridOrder: payload.gridOrder,
      localId: mp.localId,
      mp,
    });
  },
  onStateSnapshot: (states) => {
    engine.applyRemoteStates(states);
  },
  onPlayerLeft: (playerId) => {
    engine.removeRemotePlayer(playerId);
    hud.showToast('有玩家離開了比賽', 1800);
  },
  onReturnToLobby: (lobby) => {
    hud.updateLobby(lobby, mp.isHost, mp.localId);
    engine.enterLobbyView();
  },
  onDisconnected: (reason) => {
    mp.leaveRoom();
    engine.returnToMenu();
    switchTab('multi');
    showMpStatus(reason, true);
  },
  onError: (msg) => {
    showMpStatus(msg, true);
  },
});

// Mode tab switching
function switchTab(tab) {
  document.querySelectorAll('#mode-tabs button').forEach((b) => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.getElementById('panel-single').classList.toggle('hidden', tab !== 'single');
  document.getElementById('panel-multi').classList.toggle('hidden', tab !== 'multi');
}

document.querySelectorAll('#mode-tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    clearMpStatus();
    switchTab(btn.dataset.tab);
  });
});

// Singleplayer config selectors
document.querySelectorAll('#difficulty-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#difficulty-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    engine.setConfig({ difficulty: btn.dataset.value });
  });
});

document.querySelectorAll('#laps-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#laps-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedLaps = Number(btn.dataset.value);
    engine.setConfig({ totalLaps: selectedLaps });
  });
});

document.querySelectorAll('#color-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#color-selector button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedColor = btn.dataset.color;
    engine.setConfig({ playerColor: selectedColor });
  });
});

// Singleplayer Start
document.getElementById('btn-start').addEventListener('click', () => {
  engine.startRace();
});

// Multiplayer Create Room
elBtnCreateRoom.addEventListener('click', async () => {
  clearMpStatus();
  elBtnCreateRoom.disabled = true;
  elBtnJoinRoom.disabled = true;
  showMpStatus('正在建立房間並連線至配對伺服器...');
  try {
    const nickname = getNickname();
    await mp.createRoom(nickname, selectedColor, selectedLaps);
    clearMpStatus();
    engine.enterLobbyView();
  } catch (err) {
    showMpStatus(err.message || '建立房間失敗', true);
  } finally {
    elBtnCreateRoom.disabled = false;
    elBtnJoinRoom.disabled = false;
  }
});

// Multiplayer Join Room
elBtnJoinRoom.addEventListener('click', async () => {
  clearMpStatus();
  const code = elMpRoomCode.value.trim().toUpperCase();
  elBtnCreateRoom.disabled = true;
  elBtnJoinRoom.disabled = true;
  showMpStatus(`正在加入房間 ${code}...`);
  try {
    const nickname = getNickname();
    await mp.joinRoom(code, nickname, selectedColor);
    clearMpStatus();
    engine.enterLobbyView();
  } catch (err) {
    showMpStatus(err.message || '加入房間失敗', true);
  } finally {
    elBtnCreateRoom.disabled = false;
    elBtnJoinRoom.disabled = false;
  }
});

// Lobby Controls
elBtnCopyLink.addEventListener('click', async () => {
  const url = mp.getInviteUrl();
  try {
    await navigator.clipboard.writeText(url);
    elBtnCopyLink.textContent = '已複製邀請連結！';
    setTimeout(() => { elBtnCopyLink.textContent = '複製邀請連結'; }, 2000);
  } catch (_) {
    window.prompt('複製下方邀請連結分享給朋友：', url);
  }
});

document.querySelectorAll('#lobby-laps-selector button').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!mp.isHost) return;
    mp.setTotalLaps(Number(btn.dataset.value));
  });
});

document.getElementById('btn-lobby-start').addEventListener('click', () => {
  mp.startMatch();
});

document.getElementById('btn-lobby-leave').addEventListener('click', () => {
  mp.leaveRoom();
  engine.returnToMenu();
});

// Pause & Results Controls
document.getElementById('btn-resume').addEventListener('click', () => engine.resumeRace());
document.getElementById('btn-pause-restart').addEventListener('click', () => engine.startRace());
document.getElementById('btn-pause-menu').addEventListener('click', () => {
  if (engine.mode === 'MULTI') mp.leaveRoom();
  engine.returnToMenu();
});

document.getElementById('btn-race-again').addEventListener('click', () => {
  if (engine.mode === 'MULTI') {
    if (mp.isHost) mp.returnAllToLobby();
  } else {
    engine.startRace();
  }
});

document.getElementById('btn-results-menu').addEventListener('click', () => {
  if (engine.mode === 'MULTI') mp.leaveRoom();
  engine.returnToMenu();
});

// HUD Quick Actions
document.getElementById('btn-camera').addEventListener('click', () => engine.cycleCamera());
document.getElementById('btn-mute').addEventListener('click', () => engine.toggleMute());
document.getElementById('btn-hud-pause').addEventListener('click', () => {
  if (engine.state === 'RACING') engine.pauseRace();
  else if (engine.state === 'PAUSED') engine.resumeRace();
});

// Multi-touch virtual buttons
document.querySelectorAll('[data-touch]').forEach((btn) => {
  const action = btn.dataset.touch;
  const setActive = (isDown) => {
    btn.classList.toggle('active', isDown);
    engine.setTouchControl(action, isDown);
  };

  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    btn.setPointerCapture(e.pointerId);
    setActive(true);
  });
  btn.addEventListener('pointerup', (e) => {
    e.preventDefault();
    setActive(false);
  });
  btn.addEventListener('pointercancel', () => setActive(false));
  btn.addEventListener('lostpointercapture', () => setActive(false));
});

// Auto-detect ?room=XXXX invite link
const urlParams = new URLSearchParams(window.location.search);
const invitedRoom = urlParams.get('room');
if (invitedRoom && /^[A-Za-z0-9]{4}$/.test(invitedRoom.trim())) {
  const code = invitedRoom.trim().toUpperCase();
  elMpRoomCode.value = code;
  switchTab('multi');
  showMpStatus(`已偵測到邀請房號 ${code}！請輸入暱稱後點擊「加入房間」。`);
}
