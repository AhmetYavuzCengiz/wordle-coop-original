const LOCAL_SERVER_URL = "http://localhost:5173";
const API_BASE = location.protocol === "file:" ? LOCAL_SERVER_URL : "";
const IS_FILE_MODE = location.protocol === "file:";

const KEYBOARD_ROWS = [
  ["E", "R", "T", "Y", "U", "I", "O", "P", "\u011e", "\u00dc"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L", "\u015e", "\u0130"],
  ["ENTER", "Z", "C", "V", "B", "N", "M", "\u00d6", "\u00c7", "DEL"]
];

const LETTER_RE = /^[ABC\u00c7DEFG\u011eHI\u0130JKLMNO\u00d6PRS\u015eTU\u00dcVYZ]$/u;
const WORD_LENGTH = 5;

const elements = {
  roomPill: document.querySelector("#roomPill"),
  connectionPill: document.querySelector("#connectionPill"),
  serverBanner: document.querySelector("#serverBanner"),
  serverLink: document.querySelector("#serverLink"),
  retryServerBtn: document.querySelector("#retryServerBtn"),
  roomCodeDisplay: document.querySelector("#roomCodeDisplay"),
  copyRoomBtn: document.querySelector("#copyRoomBtn"),
  nameInput: document.querySelector("#nameInput"),
  roomCodeInput: document.querySelector("#roomCodeInput"),
  createRoomBtn: document.querySelector("#createRoomBtn"),
  soloRoomBtn: document.querySelector("#soloRoomBtn"),
  duelRoomBtn: document.querySelector("#duelRoomBtn"),
  competitiveRoomBtn: document.querySelector("#competitiveRoomBtn"),
  joinRoomBtn: document.querySelector("#joinRoomBtn"),
  leaveRoomBtn: document.querySelector("#leaveRoomBtn"),
  startGameBtn: document.querySelector("#startGameBtn"),
  roomStatus: document.querySelector("#roomStatus"),
  gameModeEyebrow: document.querySelector("#gameModeEyebrow"),
  gameTitle: document.querySelector("#gameTitle"),
  attemptCounter: document.querySelector("#attemptCounter"),
  board: document.querySelector("#board"),
  guessPreview: document.querySelector("#guessPreview"),
  submitGuessBtn: document.querySelector("#submitGuessBtn"),
  keyboard: document.querySelector("#keyboard"),
  toast: document.querySelector("#toast"),
  voteOverlay: document.querySelector("#voteOverlay"),
  voteEyebrow: document.querySelector("#voteEyebrow"),
  voteTitle: document.querySelector("#voteTitle"),
  voteDescription: document.querySelector("#voteDescription"),
  voteMeta: document.querySelector("#voteMeta"),
  voteActionBtn: document.querySelector("#voteActionBtn"),
  playersList: document.querySelector("#playersList"),
  playerCount: document.querySelector("#playerCount"),
  leaderboard: document.querySelector("#leaderboard"),
  matchHistory: document.querySelector("#matchHistory")
};

const app = {
  room: null,
  currentGuess: "",
  eventSource: null,
  playerId: sessionStorage.getItem("wordleCoop.playerId") || "",
  name: localStorage.getItem("wordleCoop.name") || "",
  roomCode: localStorage.getItem("wordleCoop.roomCode") || "",
  matchHistory: [],
  serverReady: !IS_FILE_MODE,
  toastTimer: null
};

elements.nameInput.value = app.name;
elements.roomCodeInput.value = location.hash.replace("#", "") || app.roomCode;
elements.serverLink.href = LOCAL_SERVER_URL;

bindEvents();
renderKeyboard();
render();
boot();
window.setInterval(renderTicker, 1000);

async function boot() {
  await checkServer();
  await refreshHistory();
  await resumeRoom();
  render();
}

function bindEvents() {
  elements.createRoomBtn.addEventListener("click", createRoom);
  elements.soloRoomBtn.addEventListener("click", createSoloRoom);
  elements.duelRoomBtn.addEventListener("click", createDuelRoom);
  elements.competitiveRoomBtn.addEventListener("click", createCompetitiveRoom);
  elements.joinRoomBtn.addEventListener("click", () => joinRoom());
  elements.leaveRoomBtn.addEventListener("click", leaveRoom);
  elements.startGameBtn.addEventListener("click", startGame);
  elements.voteActionBtn.addEventListener("click", startGame);
  elements.submitGuessBtn.addEventListener("click", submitGuess);
  elements.retryServerBtn.addEventListener("click", checkServer);
  elements.copyRoomBtn.addEventListener("click", copyRoomCode);

  elements.nameInput.addEventListener("input", () => {
    app.name = elements.nameInput.value.trim();
    localStorage.setItem("wordleCoop.name", app.name);
  });

  elements.roomCodeInput.addEventListener("input", () => {
    elements.roomCodeInput.value = normalizeRoomCode(elements.roomCodeInput.value);
  });

  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === "Enter") {
      submitGuess();
      return;
    }

    if (event.key === "Backspace") {
      removeLetter();
      return;
    }

    if (event.key.length === 1) {
      addLetter(event.key.toLocaleUpperCase("tr-TR"));
    }
  });
}

async function checkServer() {
  if (!IS_FILE_MODE) {
    app.serverReady = true;
    elements.serverBanner.hidden = true;
    return true;
  }

  elements.connectionPill.textContent = "Server aran\u0131yor";

  try {
    const response = await fetch(apiPath("/api/health"), { cache: "no-store" });
    app.serverReady = response.ok;
  } catch (_error) {
    app.serverReady = false;
  }

  elements.serverBanner.hidden = app.serverReady;
  elements.connectionPill.textContent = app.serverReady ? "Server ba\u011fl\u0131" : "Server yok";
  renderRoomControls();
  return app.serverReady;
}

async function resumeRoom() {
  if (!app.roomCode || !app.playerId || !app.name || !app.serverReady) {
    return;
  }

  try {
    await joinRoom(app.roomCode, true);
  } catch (error) {
    clearSession();
    showToast(error.message);
  }
}

async function refreshHistory() {
  if (!app.serverReady) {
    return;
  }

  try {
    const response = await fetch(apiPath("/api/history"), { cache: "no-store" });
    const data = await response.json();

    if (response.ok) {
      app.matchHistory = data.matchHistory || [];
    }
  } catch (_error) {
    app.matchHistory = [];
  }
}

async function createRoom() {
  const name = readName();

  if (!name || !(await ensureServerReady())) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson("/api/rooms", { name });
    enterRoom(payload);
    showToast("Oda kuruldu. Kodu arkada\u015flar\u0131nla payla\u015f.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function createSoloRoom() {
  const name = readName();

  if (!name || !(await ensureServerReady())) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson("/api/rooms", { name, mode: "solo" });
    enterRoom(payload);
    const started = await postJson(`/api/rooms/${payload.room.code}/start`, { playerId: payload.playerId });
    app.room = started.room;
    app.currentGuess = "";
    render();
    showToast("Solo modu basladi.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function createDuelRoom() {
  const name = readName();

  if (!name || !(await ensureServerReady())) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson("/api/rooms", { name, mode: "duel" });
    enterRoom(payload);
    showToast("1v1 odasi kuruldu. Kodu rakibinle paylas.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function createCompetitiveRoom() {
  const name = readName();

  if (!name || !(await ensureServerReady())) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson("/api/rooms", { name, mode: "competitive" });
    enterRoom(payload);
    showToast("Rekabetci oda kuruldu. 2-4 oyuncu kendi tahtasinda yarisir.");
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function joinRoom(forcedCode, silent = false) {
  const name = readName();
  const code = normalizeRoomCode(forcedCode || elements.roomCodeInput.value);

  if (!name || !code) {
    showToast("\u0130sim ve oda kodu gerekli.");
    return;
  }

  if (!(await ensureServerReady())) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson(`/api/rooms/${code}/join`, {
      name,
      playerId: app.playerId
    });
    enterRoom(payload);

    if (!silent) {
      showToast("Odaya kat\u0131ld\u0131n.");
    }
  } catch (error) {
    showToast(error.message);
    throw error;
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function leaveRoom() {
  if (!app.room || !app.playerId) {
    return;
  }

  try {
    await postJson(`/api/rooms/${app.room.code}/leave`, { playerId: app.playerId });
  } catch (error) {
    showToast(error.message);
  } finally {
    clearSession();
    render();
  }
}

async function startGame() {
  if (!app.room || !app.playerId) {
    return;
  }

  try {
    setBusy(true);
    const payload = await postJson(`/api/rooms/${app.room.code}/start`, { playerId: app.playerId });
    app.room = payload.room;
    app.currentGuess = "";
    render();
  } catch (error) {
    showToast(error.message);
  } finally {
    setBusy(false);
    renderRoomControls();
  }
}

async function submitGuess() {
  if (!canPlay()) {
    showToast("Aktif oyun ba\u015flay\u0131nca tahmin g\u00f6nderebilirsin.");
    return;
  }

  if (app.currentGuess.length !== WORD_LENGTH) {
    showToast("Tahmin 5 harfli olmal\u0131.");
    return;
  }

  try {
    const payload = await postJson(`/api/rooms/${app.room.code}/guess`, {
      playerId: app.playerId,
      guess: app.currentGuess
    });
    app.room = payload.room;
    app.currentGuess = "";
    render();
  } catch (error) {
    showToast(error.message);
  }
}

function enterRoom(payload) {
  app.playerId = payload.playerId;
  app.room = payload.room;
  app.roomCode = payload.room.code;
  app.name = elements.nameInput.value.trim();
  elements.roomCodeInput.value = app.roomCode;
  location.hash = app.roomCode;

  sessionStorage.setItem("wordleCoop.playerId", app.playerId);
  localStorage.setItem("wordleCoop.roomCode", app.roomCode);
  localStorage.setItem("wordleCoop.name", app.name);

  connectEvents();
  render();
}

function connectEvents() {
  if (app.eventSource) {
    app.eventSource.close();
  }

  const params = new URLSearchParams({
    room: app.roomCode,
    player: app.playerId
  });

  app.eventSource = new EventSource(`${apiPath("/events")}?${params}`);
  elements.connectionPill.textContent = "Ba\u011flan\u0131yor";

  app.eventSource.addEventListener("open", () => {
    elements.connectionPill.textContent = "Canl\u0131";
  });

  app.eventSource.addEventListener("state", (event) => {
    const room = JSON.parse(event.data);

    if (room.viewerInRoom === false) {
      clearSession();
      showToast("Devam oylamasina katilmadigin icin odadan cikarildin.");
      render();
      return;
    }

    app.room = room;
    render();
  });

  app.eventSource.addEventListener("error", () => {
    elements.connectionPill.textContent = "Yeniden ba\u011flan\u0131yor";
  });
}

function clearSession() {
  if (app.eventSource) {
    app.eventSource.close();
    app.eventSource = null;
  }

  app.room = null;
  app.currentGuess = "";
  app.roomCode = "";
  app.playerId = "";
  location.hash = "";
  sessionStorage.removeItem("wordleCoop.playerId");
  localStorage.removeItem("wordleCoop.roomCode");
  elements.roomCodeInput.value = "";
  elements.connectionPill.textContent = app.serverReady ? "Haz\u0131r" : "Server yok";
}

function render() {
  renderTopbar();
  renderRoomControls();
  renderBoard();
  renderPlayers();
  renderLeaderboard();
  renderMatchHistory();
  renderGuessPreview();
  renderKeyboardState();
  renderVoteOverlay();
}

function renderTicker() {
  if (!app.room?.countdown && !app.room?.vote) {
    return;
  }

  renderRoomControls();
  renderVoteOverlay();
}

function renderTopbar() {
  elements.roomPill.textContent = app.room ? `Oda ${app.room.code}` : "Oda yok";
  elements.roomCodeDisplay.textContent = app.room?.code || "------";
  elements.copyRoomBtn.disabled = !app.room;
}

function secondsLeft(endsAt) {
  return Math.max(0, Math.ceil((Number(endsAt) - Date.now()) / 1000));
}

function countdownText(room) {
  if (!room?.countdown?.endsAt) {
    return "";
  }

  const seconds = secondsLeft(room.countdown.endsAt);
  return `${seconds} sn`;
}

function voteText(room) {
  if (!room?.vote) {
    return "";
  }

  const seconds = room.vote.endsAt ? ` / ${secondsLeft(room.vote.endsAt)} sn` : "";
  return `${room.vote.approvals}/${room.vote.total} oy${seconds}`;
}

function renderVoteOverlay() {
  const room = app.room;
  const vote = room?.vote;

  if (!vote) {
    elements.voteOverlay.hidden = true;
    return;
  }

  const isNextRound = vote.type === "nextRound";
  elements.voteOverlay.hidden = false;
  elements.voteEyebrow.textContent = isNextRound ? "Yeni tur" : "Hemen basla";
  elements.voteTitle.textContent = isNextRound ? "Yeni tura gecilsin mi?" : "Tur hemen baslasin mi?";
  elements.voteDescription.textContent = isNextRound
    ? "Evet verenler sonraki turda kalir. Oy vermeyenler sure bitince lobiden cikarilir."
    : "Herkes evet derse geri sayim beklenmeden tur baslar.";
  elements.voteMeta.textContent = voteText(room);
  elements.voteActionBtn.disabled = vote.hasVoted || !canUseStartButton(room, app.serverReady);
  elements.voteActionBtn.querySelector("span:last-child").textContent = vote.hasVoted ? "Oy Verildi" : "Evet";
}

function startButtonLabel(room) {
  if (!room) {
    return "Oyunu Başlat";
  }

  if (room.status === "playing") {
    return "Tur Sürüyor";
  }

  if (room.mode === "solo") {
    return room.status === "finished" ? "Yeni Tur" : "Oyunu Başlat";
  }

  if (room.status === "finished") {
    return room.vote?.hasVoted ? "Devam Oyu Verildi" : "Yeni Tura Evet";
  }

  if (room.status === "lobby" && room.players.length >= room.maxPlayers) {
    return "Başlıyor";
  }

  if (room.vote?.type === "start") {
    return room.vote.hasVoted ? "Oy Bekleniyor" : "Evet, Başlasın";
  }

  return "Hemen Başla";
}

function canUseStartButton(room, canUseServer) {
  if (!canUseServer || !room || room.status === "playing") {
    return false;
  }

  if (room.mode === "solo") {
    return room.status === "lobby" || room.status === "finished";
  }

  if (room.status === "finished") {
    return !room.vote?.hasVoted;
  }

  if (room.status !== "lobby" || room.players.length < room.minPlayers || room.players.length >= room.maxPlayers) {
    return false;
  }

  return !room.vote?.hasVoted;
}

function renderRoomControls() {
  const room = app.room;
  const players = room?.players || [];
  const canUseServer = app.serverReady;
  const canStart = canUseStartButton(room, canUseServer);

  elements.createRoomBtn.disabled = !canUseServer || Boolean(room);
  elements.soloRoomBtn.disabled = !canUseServer || Boolean(room);
  elements.duelRoomBtn.disabled = !canUseServer || Boolean(room);
  elements.competitiveRoomBtn.disabled = !canUseServer || Boolean(room);
  elements.joinRoomBtn.disabled = !canUseServer || Boolean(room);
  elements.leaveRoomBtn.disabled = !room;
  elements.startGameBtn.disabled = !canStart;
  elements.startGameBtn.querySelector("span:last-child").textContent = startButtonLabel(room);
  elements.playerCount.textContent = `${players.length}/${room?.maxPlayers || 4}`;

  if (!canUseServer) {
    elements.roomStatus.textContent = "Terminalde node server.js \u00e7al\u0131\u015ft\u0131r, sonra tekrar dene.";
    elements.gameModeEyebrow.textContent = "Ortak tahta";
    elements.gameTitle.textContent = "Server bekleniyor";
    elements.attemptCounter.textContent = "6 hak";
    elements.submitGuessBtn.disabled = true;
    return;
  }

  if (!room) {
    elements.roomStatus.textContent = "Coop oda kur, rekabetci kur, 1v1 kur, kodla katil veya solo dene.";
    elements.gameModeEyebrow.textContent = "Ortak tahta";
    elements.gameTitle.textContent = "Lobi bekleniyor";
    elements.attemptCounter.textContent = "6 hak";
    elements.submitGuessBtn.disabled = true;
    return;
  }

  if (room.status === "lobby") {
    const missing = Math.max(0, room.minPlayers - players.length);
    const countdown = countdownText(room);
    const startVote = room.vote?.type === "start" ? ` Hemen baslama oyu: ${voteText(room)}.` : "";
    elements.gameModeEyebrow.textContent =
      room.mode === "competitive" ? "Kisisel tahtalar" : room.mode === "solo" ? "Solo tahta" : room.mode === "duel" ? "1v1 tahta" : "Ortak tahta";
    elements.roomStatus.textContent =
      room.mode === "solo"
        ? "Solo oda hazir. Turu baslatabilirsin."
        : room.mode === "competitive" && missing > 0
        ? "Rekabetci oda acik. Baslamak icin en az 2 oyuncu gerekli."
        : room.mode === "competitive" && countdown
        ? `Rekabetci mac ${countdown} sonra baslayacak.${startVote}`
        : room.mode === "competitive"
        ? "Rekabetci oda hazir. Herkes kendi tahtasinda oynar."
        : room.mode === "duel" && missing > 0
        ? "1v1 odasi acik. Rakip bekleniyor."
        : room.mode === "duel" && countdown
        ? `1v1 mac ${countdown} sonra baslayacak.${startVote}`
        : room.mode === "duel"
        ? "Rakip geldi. 1v1 maci baslatabilirsin."
        : missing > 0
        ? `Oda a\u00e7\u0131k. Ba\u015flamak i\u00e7in ${missing} oyuncu daha gerekli.`
        : countdown
        ? `Oda hazir. Tur ${countdown} sonra otomatik baslayacak.${startVote}`
        : "Oda haz\u0131r. Turu ba\u015flatabilirsin.";
    elements.gameTitle.textContent =
      room.mode === "solo"
        ? "Solo Lobi"
        : room.mode === "competitive"
        ? `Rekabetci Lobi: ${players.length}/${room.maxPlayers}`
        : room.mode === "duel"
        ? `1v1 Lobi: ${players.length}/2`
        : `Lobi: ${players.length}/${room.maxPlayers}`;
  }

  if (room.status === "playing") {
    elements.gameModeEyebrow.textContent =
      room.mode === "competitive" ? "Kendi tahtan" : room.mode === "solo" ? "Solo tahta" : room.mode === "duel" ? "1v1 tahta" : "Ortak tahta";
    elements.roomStatus.textContent =
      room.mode === "solo"
        ? "Solo deneme aktif. 6 hakkin var."
        : room.mode === "competitive"
        ? "Rekabetci mac aktif. Herkes kendi tahtasinda ayni kelimeyi ariyor."
        : room.mode === "duel"
        ? "1v1 mac aktif. Kelimeyi ilk bulan kazanir."
        : "Tahminler ortak tahtaya i\u015flenir.";
    elements.gameTitle.textContent =
      room.mode === "solo"
        ? `Solo Tur ${room.round}`
        : room.mode === "competitive"
        ? `Rekabetci Mac ${room.round}`
        : room.mode === "duel"
        ? `1v1 Mac ${room.round}`
        : `Tur ${room.round}`;
  }

  if (room.status === "finished") {
    const solvedBy = room.players.find((player) => player.id === room.solverId)?.name;
    const nextVote = room.vote?.type === "nextRound" ? ` Yeni tur oylamasi: ${voteText(room)}. Evet verenler devam eder.` : "";
    elements.gameModeEyebrow.textContent =
      room.mode === "competitive" ? "Siralama" : room.mode === "solo" ? "Solo tahta" : room.mode === "duel" ? "1v1 tahta" : "Ortak tahta";
    elements.roomStatus.textContent =
      room.mode === "competitive" && room.outcome === "ranked"
        ? `Rekabetci mac bitti. Birinci ${solvedBy || "oyuncu"}. Kelime: ${room.targetWord}.${nextVote}`
        : room.mode === "competitive"
        ? `Kimse bulamadi. Kelime: ${room.targetWord}.${nextVote}`
        : room.mode === "duel" && room.outcome === "won"
        ? `${solvedBy} kazandi. Kelime: ${room.targetWord}.${nextVote}`
        : room.mode === "duel"
        ? `Berabere. Kelime: ${room.targetWord}.${nextVote}`
        : room.outcome === "won"
        ? `Kelime bulundu: ${room.targetWord}. Son dokunu\u015f ${solvedBy || "tak\u0131mdan"} geldi.${nextVote}`
        : `Haklar bitti. Kelime: ${room.targetWord}.${nextVote}`;
    elements.gameTitle.textContent =
      room.mode === "competitive" && room.outcome === "ranked"
        ? "Rekabetci Bitti"
        : room.mode === "competitive"
        ? "Rekabetci Berabere"
        : room.mode === "duel" && room.outcome === "won"
        ? "1v1 Bitti"
        : room.mode === "duel"
        ? "1v1 Berabere"
        : room.outcome === "won"
        ? "Tak\u0131m kazand\u0131"
        : "Tur bitti";
  }

  if (room.status !== "playing" && room.vote) {
    elements.attemptCounter.textContent = voteText(room);
  } else if (room.status !== "playing" && room.countdown) {
    elements.attemptCounter.textContent = countdownText(room);
  } else {
    elements.attemptCounter.textContent = `${room.attemptsLeft}/${room.maxAttempts} hak`;
  }
  elements.submitGuessBtn.disabled = !canPlay() || app.currentGuess.length !== WORD_LENGTH;
}

function renderBoard() {
  elements.board.replaceChildren();
  const guesses = currentGuesses();

  for (let rowIndex = 0; rowIndex < 6; rowIndex += 1) {
    const row = document.createElement("div");
    row.className = "board-row";

    const guess = guesses[rowIndex];

    for (let tileIndex = 0; tileIndex < WORD_LENGTH; tileIndex += 1) {
      const tile = document.createElement("div");
      tile.className = "tile";

      if (guess) {
        tile.textContent = guess.tiles[tileIndex].letter;
        tile.classList.add(guess.tiles[tileIndex].status);
      } else if (canPlay() && rowIndex === guesses.length) {
        const letter = app.currentGuess[tileIndex] || "";
        tile.textContent = letter;

        if (letter) {
          tile.classList.add("filled");
        }
      }

      row.append(tile);
    }

    elements.board.append(row);
  }
}

function renderPlayers() {
  elements.playersList.replaceChildren();

  const players = app.room?.players || [];

  if (players.length === 0) {
    elements.playersList.append(emptyState("Oyuncular odaya girince burada g\u00f6r\u00fcn\u00fcr."));
    return;
  }

  for (const player of players) {
    const row = document.createElement("div");
    row.className = "player-row";

    const dot = document.createElement("span");
    dot.className = `status-dot${player.online ? " online" : ""}`;

    const text = document.createElement("div");
    const name = document.createElement("div");
    name.className = "player-name";
    name.textContent = player.name;
    const rank = document.createElement("div");
    rank.className = "player-rank";
    if (app.room?.mode === "competitive" && player.board) {
      const boardLabel = player.board.solved
        ? `#${player.board.place} / ${player.board.attempts} tahmin`
        : player.board.finished
        ? `bitirdi / ${player.board.attempts} tahmin`
        : `${player.board.attempts}/${app.room.maxAttempts} tahmin`;
      rank.textContent = `${player.rank} / ${player.rating} puan / ${boardLabel}`;
    } else {
      rank.textContent = `${player.rank} / ${player.rating} puan / ${player.guesses} tahmin`;
    }
    text.append(name, rank);

    const badge = document.createElement("div");
    badge.className = "score-badge";

    if (app.room?.mode === "competitive" && app.room.status === "playing" && player.board?.finished) {
      badge.textContent = player.board.solved ? `#${player.board.place}` : "Bitti";
      if (!player.board.solved) {
        badge.classList.add("negative");
      }
    } else if (player.lastDelta === null || player.lastDelta === undefined) {
      badge.textContent = "0";
    } else {
      badge.textContent = player.lastDelta > 0 ? `+${player.lastDelta}` : `${player.lastDelta}`;

      if (player.lastDelta < 0) {
        badge.classList.add("negative");
      }
    }

    row.append(dot, text, badge);
    elements.playersList.append(row);
  }
}

function renderLeaderboard() {
  elements.leaderboard.replaceChildren();

  const entries = app.room?.leaderboard || [];

  if (entries.length === 0) {
    elements.leaderboard.append(emptyState("\u0130lk tur bitince tablo dolacak."));
    return;
  }

  for (const entry of entries) {
    const row = document.createElement("div");
    row.className = "leader-row";

    const place = document.createElement("div");
    place.className = "score-badge";
    place.textContent = `#${entry.place}`;

    const text = document.createElement("div");
    const name = document.createElement("div");
    name.className = "leader-name";
    name.textContent = entry.name;
    const meta = document.createElement("div");
    meta.className = "leader-meta";
    meta.textContent = `${entry.rank} / ${entry.wins}/${entry.games} galibiyet`;
    text.append(name, meta);

    const rating = document.createElement("strong");
    rating.textContent = entry.rating;

    row.append(place, text, rating);
    elements.leaderboard.append(row);
  }
}

function renderMatchHistory() {
  elements.matchHistory.replaceChildren();

  const entries = app.room?.matchHistory || app.matchHistory || [];

  if (entries.length === 0) {
    elements.matchHistory.append(emptyState("Rankli mac bitince burada gorunecek."));
    return;
  }

  for (const entry of entries) {
    const row = document.createElement("div");
    row.className = "history-row";

    const text = document.createElement("div");
    const title = document.createElement("div");
    title.className = "history-title";
    const meta = document.createElement("div");
    meta.className = "history-meta";

    if (entry.mode === "competitive") {
      const winners = entry.winners || [];
      const names = winners.length > 0 ? winners.map((player) => player.name).join(" / ") : "Berabere";
      title.textContent = `Rekabetci: ${names}`;
      meta.textContent = `${entry.word} / ${entry.players?.length || 0} oyuncu`;
    } else if (entry.outcome === "won") {
      title.textContent = `${entry.winner.name} > ${entry.loser.name}`;
      meta.textContent = `${entry.word} / ${entry.attempts} tahmin`;
    } else {
      const names = (entry.players || []).map((player) => player.name).join(" / ");
      title.textContent = names || "Berabere";
      meta.textContent = `${entry.word} / berabere`;
    }

    const deltas = document.createElement("div");
    deltas.className = "history-delta";

    if (entry.mode === "competitive") {
      const positive = (entry.players || []).filter((player) => player.delta > 0).length;
      const negative = (entry.players || []).filter((player) => player.delta < 0).length;
      const summary = document.createElement("span");
      summary.textContent = `+${positive} / -${negative}`;
      deltas.append(summary);
    } else if (entry.outcome === "won") {
      const winnerDelta = document.createElement("span");
      winnerDelta.textContent = `+${entry.winner.delta}`;
      const loserDelta = document.createElement("span");
      loserDelta.textContent = `${entry.loser.delta}`;
      deltas.append(winnerDelta, loserDelta);
    } else {
      const drawDelta = document.createElement("span");
      drawDelta.textContent = "0";
      deltas.append(drawDelta);
    }

    text.append(title, meta);
    row.append(text, deltas);
    elements.matchHistory.append(row);
  }
}

function renderGuessPreview() {
  const padded = app.currentGuess.padEnd(WORD_LENGTH, "_");
  elements.guessPreview.textContent = Array.from(padded).slice(0, WORD_LENGTH).join("");
  elements.submitGuessBtn.disabled = !canPlay() || app.currentGuess.length !== WORD_LENGTH;
}

function renderKeyboard() {
  elements.keyboard.replaceChildren();

  for (const rowLetters of KEYBOARD_ROWS) {
    const row = document.createElement("div");
    row.className = "keyboard-row";
    const keyCount = rowLetters.reduce((total, keyValue) => total + (keyValue.length > 1 ? 2 : 1), 0);
    row.style.setProperty("--key-count", String(keyCount));

    for (const keyValue of rowLetters) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = keyValue.length > 1 ? "key wide" : "key";
      button.dataset.key = keyValue;
      button.textContent = keyValue === "ENTER" ? "\u21b5" : keyValue === "DEL" ? "\u232b" : keyValue;
      button.title = keyValue === "ENTER" ? "Tahmini g\u00f6nder" : keyValue === "DEL" ? "Sil" : keyValue;
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => handleVirtualKey(keyValue));
      row.append(button);
    }

    elements.keyboard.append(row);
  }
}

function renderKeyboardState() {
  const states = keyboardStates();

  for (const button of elements.keyboard.querySelectorAll(".key")) {
    button.classList.remove("correct", "present", "absent");
    const status = states.get(button.dataset.key);

    if (status) {
      button.classList.add(status);
    }
  }
}

function keyboardStates() {
  const priority = { absent: 1, present: 2, correct: 3 };
  const states = new Map();

  for (const guess of currentGuesses()) {
    for (const tile of guess.tiles) {
      const current = states.get(tile.letter);

      if (!current || priority[tile.status] > priority[current]) {
        states.set(tile.letter, tile.status);
      }
    }
  }

  return states;
}

function handleVirtualKey(keyValue) {
  if (keyValue === "ENTER") {
    submitGuess();
    return;
  }

  if (keyValue === "DEL") {
    removeLetter();
    return;
  }

  addLetter(keyValue);
}

function addLetter(letter) {
  if (!canPlay() || app.currentGuess.length >= WORD_LENGTH || !LETTER_RE.test(letter)) {
    return;
  }

  app.currentGuess += letter;
  renderBoard();
  renderGuessPreview();
}

function removeLetter() {
  if (!canPlay()) {
    return;
  }

  app.currentGuess = app.currentGuess.slice(0, -1);
  renderBoard();
  renderGuessPreview();
}

function currentGuesses() {
  return app.room?.guesses || [];
}

function canPlay() {
  if (!app.room || !app.playerId || app.room.status !== "playing") {
    return false;
  }

  if (app.room.mode !== "coop") {
    return Boolean(app.room.myBoard && !app.room.myBoard.finished && app.room.myBoard.guesses < app.room.maxAttempts);
  }

  return true;
}

function readName() {
  const name = elements.nameInput.value.trim();

  if (name.length < 2) {
    showToast("Oyuncu ad\u0131 en az 2 karakter olmal\u0131.");
    return "";
  }

  localStorage.setItem("wordleCoop.name", name);
  return name;
}

function normalizeRoomCode(value) {
  return String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLocaleUpperCase("tr-TR")
    .slice(0, 6);
}

async function ensureServerReady() {
  if (app.serverReady) {
    return true;
  }

  const ready = await checkServer();

  if (!ready) {
    showToast("Server kapal\u0131. Terminalde node server.js \u00e7al\u0131\u015ft\u0131r.");
  }

  return ready;
}

async function postJson(path, payload) {
  const response = await fetch(apiPath(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "\u0130\u015flem ba\u015far\u0131s\u0131z.");
  }

  return data;
}

function apiPath(path) {
  return `${API_BASE}${path}`;
}

function setBusy(isBusy) {
  elements.createRoomBtn.disabled = isBusy || !app.serverReady;
  elements.soloRoomBtn.disabled = isBusy || !app.serverReady;
  elements.duelRoomBtn.disabled = isBusy || !app.serverReady;
  elements.competitiveRoomBtn.disabled = isBusy || !app.serverReady;
  elements.joinRoomBtn.disabled = isBusy || !app.serverReady;
  elements.startGameBtn.disabled = isBusy || elements.startGameBtn.disabled;
}

async function copyRoomCode() {
  if (!app.room?.code) {
    return;
  }

  const roomUrl = IS_FILE_MODE ? `${LOCAL_SERVER_URL}/#${app.room.code}` : `${location.origin}/#${app.room.code}`;
  const text = `${app.room.code} - ${roomUrl}`;

  try {
    await navigator.clipboard.writeText(text);
    showToast("Oda kodu kopyaland\u0131.");
  } catch (_error) {
    showToast(`Oda kodu: ${app.room.code}`);
  }
}

function showToast(message) {
  elements.toast.textContent = message;
  window.clearTimeout(app.toastTimer);
  app.toastTimer = window.setTimeout(() => {
    elements.toast.textContent = "";
  }, 3400);
}

function emptyState(message) {
  const node = document.createElement("div");
  node.className = "empty-state";
  node.textContent = message;
  return node;
}
