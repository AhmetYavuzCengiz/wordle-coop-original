const crypto = require("crypto");
const fs = require("fs");
const http = require("http");
const path = require("path");

const PORT = Number(process.env.PORT || 5173);
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const LEADERBOARD_FILE = path.join(DATA_DIR, "leaderboard.json");
const MATCH_HISTORY_FILE = path.join(DATA_DIR, "match-history.json");
const VALID_GUESSES_FILE = path.join(__dirname, "words", "valid-guesses.txt");

const RANK_VERSION = 2;
const STARTING_RATING = 0;
const SOLO_MIN_PLAYERS = 1;
const DUEL_PLAYERS = 2;
const MIN_PLAYERS = 2;
const MAX_PLAYERS = 4;
const MAX_ATTEMPTS = 6;
const WORD_LENGTH = 5;
const MATCH_HISTORY_LIMIT = 50;
const TARGET_REPEAT_RECOVERY_ROUNDS = 12;
const TARGET_REPEAT_MIN_WEIGHT = 0.06;
const TARGET_HISTORY_LIMIT = TARGET_REPEAT_RECOVERY_ROUNDS;
const LOBBY_COUNTDOWN_SECONDS = 30;
const LOBBY_JOIN_BONUS_SECONDS = 10;
const FULL_LOBBY_COUNTDOWN_SECONDS = 3;
const NEXT_ROUND_VOTE_SECONDS = 20;
const NEXT_ROUND_COUNTDOWN_SECONDS = 3;
const COMPETITIVE_WIN_SLOTS = {
  2: 1,
  3: 2,
  4: 2
};
const LETTER_RE = /^[ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ]+$/u;
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Private-Network": "true"
};

const TARGET_WORDS = [
  "ABONE",
  "ACEMİ",
  "AÇLIK",
  "ADRES",
  "AKICI",
  "AKŞAM",
  "ALTIN",
  "ANLIK",
  "ARABA",
  "ARMUT",
  "AYDIN",
  "BAHAR",
  "BALIK",
  "BASIN",
  "BAVUL",
  "BEKAR",
  "BEYAZ",
  "BİLET",
  "BİLİM",
  "BİREY",
  "BİTKİ",
  "BORSA",
  "BOYUT",
  "BÖLÜM",
  "BULUT",
  "BURUN",
  "CEVAP",
  "ÇANTA",
  "ÇİÇEK",
  "ÇİZGİ",
  "ÇOCUK",
  "DALGA",
  "DAVET",
  "DENİZ",
  "DİKEN",
  "DİLEK",
  "DOLAP",
  "DUMAN",
  "DÜNYA",
  "EKMEK",
  "ELMAS",
  "FİKİR",
  "GELİN",
  "GİZLİ",
  "GÜNEŞ",
  "GÜVEN",
  "GÜZEL",
  "HAFİF",
  "HAKLI",
  "HAYAL",
  "HAYAT",
  "İKİLİ",
  "İLHAM",
  "İNSAN",
  "KAHVE",
  "KALEM",
  "KANAL",
  "KANIT",
  "KAPAK",
  "KARAR",
  "KAVUN",
  "KEMAN",
  "KESİN",
  "KİRAZ",
  "KİTAP",
  "KÖPEK",
  "KÖPRÜ",
  "KURUŞ",
  "KUTUP",
  "KÜÇÜK",
  "KÜTÜK",
  "LİMAN",
  "MADEN",
  "MAKAS",
  "MASAL",
  "MERAK",
  "MİRAS",
  "MUTLU",
  "NEDEN",
  "NEFES",
  "NOKTA",
  "ORTAK",
  "ÖZGÜR",
  "PAZAR",
  "RADYO",
  "RAKAM",
  "ROMAN",
  "SABAH",
  "SAHİL",
  "SAKIZ",
  "SAKİN",
  "SANAL",
  "SARAY",
  "SAYGI",
  "SEBEP",
  "SEÇİM",
  "SEVGİ",
  "SICAK",
  "SİYAH",
  "SOĞUK",
  "SORUN",
  "ŞEKER",
  "ŞEHİR",
  "ŞİFRE",
  "ŞÜPHE",
  "TABAK",
  "TAKIM",
  "TARİH",
  "TAVIR",
  "TEMEL",
  "TOPLU",
  "TURŞU",
  "UYGUN",
  "ÜCRET",
  "VAPUR",
  "VİRAJ",
  "YAKIN",
  "YALAN",
  "YANIT",
  "YASAK",
  "YAZAR",
  "YEMEK",
  "YEŞİL",
  "YOLCU",
  "YORUM",
  "ZAMAN",
  "ZEMİN",
  "ZİHİN"
];

const VALID_GUESSES = loadValidGuesses();

const rooms = new Map();
const clientsByRoom = new Map();
const connectionCounts = new Map();
const roomTimers = new Map();
let leaderboard = loadLeaderboard();
let matchHistory = loadMatchHistory();

function loadLeaderboard() {
  try {
    if (!fs.existsSync(LEADERBOARD_FILE)) {
      return {};
    }

    const saved = JSON.parse(fs.readFileSync(LEADERBOARD_FILE, "utf8"));
    const normalized = {};

    for (const [key, entry] of Object.entries(saved)) {
      if (!entry || typeof entry !== "object") {
        continue;
      }

      const migrated = entry.rankVersion === RANK_VERSION;
      const rating = migrated ? Number(entry.rating) || STARTING_RATING : STARTING_RATING;
      normalized[key] = {
        key: entry.key || key,
        name: entry.name || key,
        rating: migrated ? Math.round(rating) : STARTING_RATING,
        games: Number(entry.games) || 0,
        wins: Number(entry.wins) || 0,
        solves: Number(entry.solves) || 0,
        lastDelta: migrated ? Number(entry.lastDelta) || 0 : 0,
        lastPlayedAt: entry.lastPlayedAt || null,
        rankVersion: RANK_VERSION
      };
    }

    return normalized;
  } catch (error) {
    console.warn("Leaderboard okunamadi, temiz baslatiliyor:", error.message);
    return {};
  }
}

function saveLeaderboard() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(LEADERBOARD_FILE, JSON.stringify(leaderboard, null, 2), "utf8");
}

function loadMatchHistory() {
  try {
    if (!fs.existsSync(MATCH_HISTORY_FILE)) {
      return [];
    }

    const saved = JSON.parse(fs.readFileSync(MATCH_HISTORY_FILE, "utf8"));
    return Array.isArray(saved) ? saved.slice(0, MATCH_HISTORY_LIMIT) : [];
  } catch (error) {
    console.warn("Mac gecmisi okunamadi, temiz baslatiliyor:", error.message);
    return [];
  }
}

function saveMatchHistory() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(MATCH_HISTORY_FILE, JSON.stringify(matchHistory.slice(0, MATCH_HISTORY_LIMIT), null, 2), "utf8");
}

function sanitizeName(value) {
  const name = String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 18);

  if (name.length < 2) {
    throw httpError(400, "Oyuncu adı en az 2 karakter olmalı.");
  }

  return name;
}

function profileKey(name) {
  return name.toLocaleLowerCase("tr-TR");
}

function ensureProfile(name) {
  const key = profileKey(name);

  if (!leaderboard[key]) {
    leaderboard[key] = {
      key,
      name,
      rating: STARTING_RATING,
      games: 0,
      wins: 0,
      solves: 0,
      lastDelta: 0,
      lastPlayedAt: null,
      rankVersion: RANK_VERSION
    };
  }

  leaderboard[key].name = name;
  leaderboard[key].rankVersion = RANK_VERSION;
  return leaderboard[key];
}

function rankTitle(rating) {
  if (rating >= 200) return "Efsane";
  if (rating >= 120) return "Usta";
  if (rating >= 60) return "Stratejist";
  if (rating >= 20) return "Kasif";
  if (rating > 0) return "Caylak";
  return "Yeni Baslayan";
}

function leaderboardList(limit = 20) {
  return Object.values(leaderboard)
    .sort((a, b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name, "tr"))
    .slice(0, limit)
    .map((entry, index) => ({
      place: index + 1,
      name: entry.name,
      rating: entry.rating,
      rank: rankTitle(entry.rating),
      games: entry.games,
      wins: entry.wins,
      solves: entry.solves,
      lastDelta: entry.lastDelta
    }));
}

function normalizeGuess(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, "")
    .toLocaleUpperCase("tr-TR");
}

function loadValidGuesses() {
  const guesses = new Set(TARGET_WORDS);

  try {
    const lines = fs.readFileSync(VALID_GUESSES_FILE, "utf8").split(/\r?\n/);

    for (const line of lines) {
      const word = normalizeGuess(line.split("#")[0]);

      if (Array.from(word).length === WORD_LENGTH && LETTER_RE.test(word)) {
        guesses.add(word);
      }
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn(`Tahmin sozlugu okunamadi: ${error.message}`);
    }
  }

  return guesses;
}

function validateGuess(rawGuess) {
  const guess = normalizeGuess(rawGuess);
  const letters = Array.from(guess);

  if (letters.length !== WORD_LENGTH) {
    throw httpError(400, "Tahmin 5 harfli olmalı.");
  }

  if (!LETTER_RE.test(guess)) {
    throw httpError(400, "Tahmin sadece Türkçe harflerden oluşmalı.");
  }

  if (!VALID_GUESSES.has(guess)) {
    throw httpError(400, "Kelime sözlükte yok.");
  }

  return guess;
}

function scoreGuess(guess, target) {
  const guessLetters = Array.from(guess);
  const targetLetters = Array.from(target);
  const result = guessLetters.map((letter) => ({ letter, status: "absent" }));
  const remaining = new Map();

  for (let index = 0; index < WORD_LENGTH; index += 1) {
    if (guessLetters[index] === targetLetters[index]) {
      result[index].status = "correct";
    } else {
      remaining.set(targetLetters[index], (remaining.get(targetLetters[index]) || 0) + 1);
    }
  }

  for (let index = 0; index < WORD_LENGTH; index += 1) {
    if (result[index].status === "correct") {
      continue;
    }

    const letter = guessLetters[index];
    const count = remaining.get(letter) || 0;

    if (count > 0) {
      result[index].status = "present";
      remaining.set(letter, count - 1);
    }
  }

  return result;
}

function createRoom(name, options = {}) {
  const isSolo = options.mode === "solo" || options.solo === true;
  const isDuel = options.mode === "duel" || options.mode === "1v1";
  const isCompetitive = options.mode === "competitive" || options.mode === "arena";
  const mode = isSolo ? "solo" : isDuel ? "duel" : isCompetitive ? "competitive" : "coop";
  const code = uniqueRoomCode();
  const room = {
    code,
    mode,
    minPlayers: isSolo ? SOLO_MIN_PLAYERS : DUEL_PLAYERS,
    maxPlayers: isSolo ? SOLO_MIN_PLAYERS : isDuel ? DUEL_PLAYERS : MAX_PLAYERS,
    status: "lobby",
    players: new Map(),
    guesses: [],
    playerBoards: new Map(),
    countdown: null,
    vote: null,
    targetWord: null,
    targetHistory: [],
    outcome: null,
    solverId: null,
    round: 0,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null
  };
  rooms.set(code, room);
  const player = addPlayer(room, name);

  return { room, player };
}

function uniqueRoomCode() {
  let code = "";

  do {
    code = crypto.randomBytes(3).toString("hex").toLocaleUpperCase("tr-TR");
  } while (rooms.has(code));

  return code;
}

function addPlayer(room, rawName, requestedPlayerId) {
  const name = sanitizeName(rawName);
  const key = profileKey(name);
  const existingPlayer = requestedPlayerId ? room.players.get(requestedPlayerId) : null;

  if (existingPlayer) {
    existingPlayer.online = true;
    existingPlayer.lastSeenAt = Date.now();
    ensureProfile(existingPlayer.name);
    return existingPlayer;
  }

  const sameNamePlayer = Array.from(room.players.values()).find((player) => player.profileKey === key);

  if (sameNamePlayer) {
    if (!sameNamePlayer.online) {
      sameNamePlayer.online = true;
      sameNamePlayer.lastSeenAt = Date.now();
      ensureProfile(sameNamePlayer.name);
      return sameNamePlayer;
    }

    throw httpError(409, "Bu isim odada kullanılıyor.");
  }

  if (room.status !== "lobby") {
    throw httpError(409, "Mac basladiktan sonra yeni oyuncu katilamaz.");
  }

  if (room.players.size >= room.maxPlayers) {
    throw httpError(409, `Bu oda dolu. En fazla ${room.maxPlayers} oyuncu girebilir.`);
  }

  const profile = ensureProfile(name);
  const player = {
    id: crypto.randomUUID(),
    name,
    profileKey: key,
    online: true,
    joinedAt: Date.now(),
    lastSeenAt: Date.now(),
    lastDelta: null
  };
  room.players.set(player.id, player);
  profile.lastPlayedAt = profile.lastPlayedAt || null;

  return player;
}

function startGame(room) {
  const minPlayers = room.minPlayers || MIN_PLAYERS;

  if (room.players.size < minPlayers) {
    throw httpError(409, `Oyunu başlatmak için en az ${minPlayers} oyuncu gerekir.`);
  }

  clearRoomTimer(room);
  const target = randomTargetWord(room);

  room.status = "playing";
  room.guesses = [];
  room.playerBoards = usesPersonalBoards(room) ? createCompetitiveBoards(room) : new Map();
  room.countdown = null;
  room.vote = null;
  room.targetWord = target;
  room.outcome = null;
  room.solverId = null;
  room.startedAt = Date.now();
  room.finishedAt = null;
  room.round += 1;
  rememberTargetWord(room, target);

  for (const player of room.players.values()) {
    player.lastDelta = null;
  }
}

function randomTargetWord(room = null) {
  const fixedTarget = normalizeGuess(process.env.FIXED_TARGET_WORD || "");

  if (TARGET_WORDS.includes(fixedTarget)) {
    return fixedTarget;
  }

  const previousTarget = room?.targetWord || null;
  const history = Array.isArray(room?.targetHistory) ? room.targetHistory : [];
  const weightedWords = TARGET_WORDS
    .map((word) => ({
      word,
      weight: targetWordWeight(word, history, previousTarget)
    }))
    .filter((entry) => entry.weight > 0);

  const pool = weightedWords.length > 0 ? weightedWords : TARGET_WORDS.map((word) => ({ word, weight: 1 }));
  const totalWeight = pool.reduce((total, entry) => total + entry.weight, 0);
  let cursor = Math.random() * totalWeight;

  for (const entry of pool) {
    cursor -= entry.weight;

    if (cursor <= 0) {
      return entry.word;
    }
  }

  return pool[pool.length - 1].word;
}

function targetWordWeight(word, history, previousTarget) {
  if (TARGET_WORDS.length > 1 && word === previousTarget) {
    return 0;
  }

  const lastIndex = history.lastIndexOf(word);

  if (lastIndex === -1) {
    return 1;
  }

  const roundsSinceLastSeen = history.length - lastIndex;

  if (roundsSinceLastSeen >= TARGET_REPEAT_RECOVERY_ROUNDS) {
    return 1;
  }

  const recovery = roundsSinceLastSeen / TARGET_REPEAT_RECOVERY_ROUNDS;
  return TARGET_REPEAT_MIN_WEIGHT + (1 - TARGET_REPEAT_MIN_WEIGHT) * recovery * recovery;
}

function rememberTargetWord(room, target) {
  if (!Array.isArray(room.targetHistory)) {
    room.targetHistory = [];
  }

  room.targetHistory.push(target);
  room.targetHistory = room.targetHistory.slice(-TARGET_HISTORY_LIMIT);
}

function clearRoomTimer(room) {
  const timer = roomTimers.get(room.code);

  if (timer) {
    clearTimeout(timer);
    roomTimers.delete(room.code);
  }
}

function scheduleRoomTimer(room, endsAt, callback) {
  clearRoomTimer(room);
  const delay = Math.max(0, endsAt - Date.now());
  const timer = setTimeout(() => {
    roomTimers.delete(room.code);
    callback();
  }, delay);
  roomTimers.set(room.code, timer);
}

function isMultiplayerRoom(room) {
  return room.mode !== "solo";
}

function usesPersonalBoards(room) {
  return room.mode !== "coop";
}

function lobbyCountdownSeconds(room) {
  if (room.players.size >= room.maxPlayers) {
    return FULL_LOBBY_COUNTDOWN_SECONDS;
  }

  const extraPlayers = Math.max(0, room.players.size - (room.minPlayers || MIN_PLAYERS));
  return Math.max(
    FULL_LOBBY_COUNTDOWN_SECONDS,
    LOBBY_COUNTDOWN_SECONDS - extraPlayers * LOBBY_JOIN_BONUS_SECONDS
  );
}

function updateLobbyCountdown(room, preferredSeconds = null) {
  if (!isMultiplayerRoom(room) || room.status !== "lobby" || room.players.size < (room.minPlayers || MIN_PLAYERS)) {
    room.countdown = null;
    if (room.vote?.type === "start") {
      room.vote = null;
    }
    clearRoomTimer(room);
    return;
  }

  const seconds = preferredSeconds || lobbyCountdownSeconds(room);
  const endsAt = Date.now() + seconds * 1000;

  if (room.countdown?.endsAt && room.countdown.endsAt <= endsAt) {
    if (room.vote?.type === "start") {
      room.vote.endsAt = room.countdown.endsAt;
    }
    return;
  }

  room.countdown = {
    type: preferredSeconds === NEXT_ROUND_COUNTDOWN_SECONDS ? "nextRound" : "lobby",
    endsAt
  };
  if (room.vote?.type === "start") {
    room.vote.endsAt = endsAt;
  }

  scheduleRoomTimer(room, endsAt, () => {
    if (room.status === "lobby" && room.players.size >= (room.minPlayers || MIN_PLAYERS)) {
      startGame(room);
      broadcast(room);
    }
  });
}

function pruneVote(room) {
  if (!room.vote) {
    return;
  }

  for (const playerId of Array.from(room.vote.approvals)) {
    if (!room.players.has(playerId)) {
      room.vote.approvals.delete(playerId);
    }
  }
}

function currentVoteApprovals(room) {
  if (!room.vote) {
    return 0;
  }

  pruneVote(room);
  return room.vote.approvals.size;
}

function allPlayersApproved(room) {
  return room.players.size > 0 && currentVoteApprovals(room) >= room.players.size;
}

function openStartVote(room, playerId) {
  if (!room.vote || room.vote.type !== "start") {
    room.vote = {
      type: "start",
      approvals: new Set(),
      requestedAt: Date.now(),
      endsAt: room.countdown?.endsAt || null
    };
  }

  room.vote.approvals.add(playerId);

  if (allPlayersApproved(room)) {
    startGame(room);
  }
}

function openNextRoundVote(room) {
  if (!isMultiplayerRoom(room)) {
    return;
  }

  const endsAt = Date.now() + NEXT_ROUND_VOTE_SECONDS * 1000;
  room.countdown = null;
  room.vote = {
    type: "nextRound",
    approvals: new Set(),
    requestedAt: Date.now(),
    endsAt
  };

  scheduleRoomTimer(room, endsAt, () => {
    resolveNextRoundVote(room);
    broadcast(room);
  });
}

function approveNextRoundVote(room, playerId) {
  if (!room.vote || room.vote.type !== "nextRound") {
    openNextRoundVote(room);
  }

  room.vote.approvals.add(playerId);

  if (allPlayersApproved(room)) {
    resolveNextRoundVote(room);
  }
}

function resetRoomToLobby(room) {
  room.status = "lobby";
  room.guesses = [];
  room.playerBoards = new Map();
  room.targetWord = null;
  room.outcome = null;
  room.solverId = null;
  room.startedAt = null;
  room.finishedAt = null;
}

function resolveNextRoundVote(room) {
  if (!room.vote || room.vote.type !== "nextRound") {
    return;
  }

  clearRoomTimer(room);
  const approvals = new Set(room.vote.approvals);

  for (const playerId of Array.from(room.players.keys())) {
    if (!approvals.has(playerId)) {
      room.players.delete(playerId);
    }
  }

  room.vote = null;
  resetRoomToLobby(room);

  if (room.players.size >= (room.minPlayers || MIN_PLAYERS)) {
    updateLobbyCountdown(room, NEXT_ROUND_COUNTDOWN_SECONDS);
  } else {
    updateLobbyCountdown(room);
  }
}

function onRoomMembershipChanged(room) {
  pruneVote(room);

  if (room.status === "lobby") {
    updateLobbyCountdown(room);

    if (room.vote?.type === "start" && allPlayersApproved(room)) {
      startGame(room);
    }
  } else if (room.status === "finished" && room.vote?.type === "nextRound" && allPlayersApproved(room)) {
    resolveNextRoundVote(room);
  }
}

function requestRoomStart(room, playerId) {
  if (!room.players.has(playerId)) {
    throw httpError(403, "Oyunu sadece odadaki oyuncular baslatabilir.");
  }

  if (room.status === "playing") {
    throw httpError(409, "Tur zaten suruyor.");
  }

  if (room.mode === "solo") {
    startGame(room);
    return;
  }

  if (room.status === "finished") {
    approveNextRoundVote(room, playerId);
    return;
  }

  if (room.status !== "lobby") {
    throw httpError(409, "Bu oda su an baslatilamaz.");
  }

  if (room.players.size < (room.minPlayers || MIN_PLAYERS)) {
    throw httpError(409, `Baslamak icin en az ${room.minPlayers || MIN_PLAYERS} oyuncu gerekir.`);
  }

  if (room.players.size >= room.maxPlayers) {
    updateLobbyCountdown(room, FULL_LOBBY_COUNTDOWN_SECONDS);
    return;
  }

  openStartVote(room, playerId);
}

function createCompetitiveBoards(room) {
  const boards = new Map();

  for (const player of room.players.values()) {
    boards.set(player.id, {
      playerId: player.id,
      guesses: [],
      solvedAt: null,
      solvedOrder: null,
      finished: false,
      exhausted: false,
      finishedAt: null
    });
  }

  return boards;
}

function competitiveBoard(room, playerId) {
  if (!(room.playerBoards instanceof Map)) {
    room.playerBoards = new Map();
  }

  if (!room.playerBoards.has(playerId)) {
    room.playerBoards.set(playerId, {
      playerId,
      guesses: [],
      solvedAt: null,
      solvedOrder: null,
      finished: false,
      exhausted: false,
      finishedAt: null
    });
  }

  return room.playerBoards.get(playerId);
}

function submitCompetitiveGuess(room, player, rawGuess) {
  const board = competitiveBoard(room, player.id);

  if (board.finished) {
    throw httpError(409, "Bu turdaki tahtan tamamlandi.");
  }

  if (board.guesses.length >= MAX_ATTEMPTS) {
    throw httpError(409, "Tahmin hakkin kalmadi.");
  }

  const word = validateGuess(rawGuess);

  if (board.guesses.some((guess) => guess.word === word)) {
    throw httpError(409, "Bu kelime zaten denendi.");
  }

  const tiles = scoreGuess(word, room.targetWord);
  const guess = {
    id: crypto.randomUUID(),
    playerId: player.id,
    playerName: player.name,
    word,
    tiles,
    createdAt: Date.now()
  };

  board.guesses.push(guess);
  room.guesses.push(guess);
  player.lastSeenAt = Date.now();

  if (word === room.targetWord) {
    board.solvedOrder = competitiveSolvedCount(room);
    board.solvedAt = guess.createdAt;
    board.finished = true;
    board.finishedAt = guess.createdAt;
  } else if (board.guesses.length >= MAX_ATTEMPTS) {
    board.exhausted = true;
    board.finished = true;
    board.finishedAt = guess.createdAt;
  }

  if (competitiveRoundComplete(room)) {
    finishGame(room, "ranked", null);
  }

  return guess;
}

function submitPersonalGuess(room, player, rawGuess) {
  const board = competitiveBoard(room, player.id);

  if (board.finished) {
    throw httpError(409, "Bu turdaki tahtan tamamlandi.");
  }

  if (board.guesses.length >= MAX_ATTEMPTS) {
    throw httpError(409, "Tahmin hakkin kalmadi.");
  }

  const word = validateGuess(rawGuess);

  if (board.guesses.some((guess) => guess.word === word)) {
    throw httpError(409, "Bu kelime zaten denendi.");
  }

  const tiles = scoreGuess(word, room.targetWord);
  const guess = {
    id: crypto.randomUUID(),
    playerId: player.id,
    playerName: player.name,
    word,
    tiles,
    createdAt: Date.now()
  };

  board.guesses.push(guess);
  room.guesses.push(guess);
  player.lastSeenAt = Date.now();

  if (word === room.targetWord) {
    board.solvedOrder = competitiveSolvedCount(room);
    board.solvedAt = guess.createdAt;
    board.finished = true;
    board.finishedAt = guess.createdAt;
    finishGame(room, "won", player.id);
  } else if (board.guesses.length >= MAX_ATTEMPTS) {
    board.exhausted = true;
    board.finished = true;
    board.finishedAt = guess.createdAt;

    if (room.mode === "solo" || competitiveRoundComplete(room)) {
      finishGame(room, "lost", null);
    }
  }

  return guess;
}

function competitiveSolvedCount(room) {
  return Array.from(room.playerBoards.values()).filter((board) => board.solvedAt).length + 1;
}

function competitiveRoundComplete(room) {
  return Array.from(room.players.keys()).every((playerId) => competitiveBoard(room, playerId).finished);
}

function boardProgress(board) {
  return board.guesses.reduce((best, guess) => {
    const score = guess.tiles.reduce((total, tile) => {
      if (tile.status === "correct") {
        return total + 2;
      }

      if (tile.status === "present") {
        return total + 1;
      }

      return total;
    }, 0);

    return Math.max(best, score);
  }, 0);
}

function competitiveStandings(room) {
  return Array.from(room.players.values())
    .map((player) => {
      const board = competitiveBoard(room, player.id);
      return {
        player,
        playerId: player.id,
        name: player.name,
        solved: Boolean(board.solvedAt),
        solvedAt: board.solvedAt,
        solvedOrder: board.solvedOrder,
        exhausted: board.exhausted,
        finished: board.finished,
        finishedAt: board.finishedAt,
        attempts: board.guesses.length,
        progress: boardProgress(board)
      };
    })
    .sort((a, b) => {
      if (a.solved !== b.solved) {
        return a.solved ? -1 : 1;
      }

      if (a.solved && b.solved) {
        return a.attempts - b.attempts || a.solvedAt - b.solvedAt || a.name.localeCompare(b.name, "tr");
      }

      return b.progress - a.progress || b.attempts - a.attempts || (a.finishedAt || 0) - (b.finishedAt || 0) || a.name.localeCompare(b.name, "tr");
    })
    .map((entry, index) => ({ ...entry, place: index + 1 }));
}

function submitGuess(room, playerId, rawGuess) {
  if (room.status !== "playing") {
    throw httpError(409, "Bu odada şu an aktif oyun yok.");
  }

  const player = room.players.get(playerId);

  if (!player) {
    throw httpError(403, "Bu odada oyuncu olarak görünmüyorsun.");
  }

  if (room.mode === "competitive") {
    return submitCompetitiveGuess(room, player, rawGuess);
  }

  if (usesPersonalBoards(room)) {
    return submitPersonalGuess(room, player, rawGuess);
  }

  if (room.guesses.length >= MAX_ATTEMPTS) {
    throw httpError(409, "Tahmin hakkı kalmadı.");
  }

  const word = validateGuess(rawGuess);

  if (room.guesses.some((guess) => guess.word === word)) {
    throw httpError(409, "Bu kelime zaten denendi.");
  }

  const tiles = scoreGuess(word, room.targetWord);
  const guess = {
    id: crypto.randomUUID(),
    playerId: player.id,
    playerName: player.name,
    word,
    tiles,
    createdAt: Date.now()
  };

  room.guesses.push(guess);
  player.lastSeenAt = Date.now();

  if (word === room.targetWord) {
    finishGame(room, "won", player.id);
  } else if (room.guesses.length >= MAX_ATTEMPTS) {
    finishGame(room, "lost", null);
  }

  return guess;
}

function duelPointDelta(winnerRating, loserRating) {
  const difference = loserRating - winnerRating;
  const delta = 10 + Math.round(difference / 25);
  return Math.max(2, Math.min(25, delta));
}

function applyRatingDelta(profile, delta) {
  const before = profile.rating;
  profile.rating = before + delta;
  return profile.rating - before;
}

function matchHistoryList(limit = 8) {
  return matchHistory.slice(0, limit);
}

function recordMatch(entry) {
  matchHistory.unshift({
    id: crypto.randomUUID(),
    finishedAt: Date.now(),
    ...entry
  });
  matchHistory = matchHistory.slice(0, MATCH_HISTORY_LIMIT);
  saveMatchHistory();
}

function finishDuelGame(room, outcome, solverId) {
  const players = Array.from(room.players.values());
  const attemptsUsed = solverId
    ? competitiveBoard(room, solverId).guesses.length
    : Math.max(0, ...players.map((player) => competitiveBoard(room, player.id).guesses.length));

  if (outcome === "won" && solverId && players.length === DUEL_PLAYERS) {
    const winner = players.find((player) => player.id === solverId);
    const loser = players.find((player) => player.id !== solverId);
    const winnerProfile = ensureProfile(winner.name);
    const loserProfile = ensureProfile(loser.name);
    const winnerBefore = winnerProfile.rating;
    const loserBefore = loserProfile.rating;
    const delta = duelPointDelta(winnerBefore, loserBefore);
    const winnerDelta = applyRatingDelta(winnerProfile, delta);
    const loserDelta = applyRatingDelta(loserProfile, -delta);

    winnerProfile.games += 1;
    winnerProfile.wins += 1;
    winnerProfile.solves += 1;
    winnerProfile.lastDelta = winnerDelta;
    winnerProfile.lastPlayedAt = Date.now();

    loserProfile.games += 1;
    loserProfile.lastDelta = loserDelta;
    loserProfile.lastPlayedAt = Date.now();

    winner.lastDelta = winnerDelta;
    loser.lastDelta = loserDelta;

    recordMatch({
      mode: "duel",
      roomCode: room.code,
      word: room.targetWord,
      outcome: "won",
      attempts: attemptsUsed,
      winner: {
        name: winner.name,
        before: winnerBefore,
        after: winnerProfile.rating,
        delta: winnerDelta
      },
      loser: {
        name: loser.name,
        before: loserBefore,
        after: loserProfile.rating,
        delta: loserDelta
      }
    });
    saveLeaderboard();
    return;
  }

  for (const player of players) {
    const profile = ensureProfile(player.name);
    profile.games += 1;
    profile.lastDelta = 0;
    profile.lastPlayedAt = Date.now();
    player.lastDelta = 0;
  }

  recordMatch({
    mode: "duel",
    roomCode: room.code,
    word: room.targetWord,
    outcome: "draw",
    attempts: attemptsUsed,
    players: players.map((player) => {
      const profile = ensureProfile(player.name);
      return {
        name: player.name,
        before: profile.rating,
        after: profile.rating,
        delta: 0
      };
    })
  });
  saveLeaderboard();
}

function competitivePointDelta(playerRating, opponentAverage, direction) {
  const difference = direction > 0 ? opponentAverage - playerRating : playerRating - opponentAverage;
  const delta = 10 + Math.round(difference / 35);
  return Math.max(4, Math.min(24, delta));
}

function averageRating(entries) {
  if (entries.length === 0) {
    return STARTING_RATING;
  }

  const total = entries.reduce((sum, entry) => sum + ensureProfile(entry.name).rating, 0);
  return total / entries.length;
}

function finishCompetitiveGame(room) {
  const standings = competitiveStandings(room);
  const solvedCount = standings.filter((entry) => entry.solved).length;

  if (solvedCount === 0) {
    room.outcome = "draw";

    for (const entry of standings) {
      const profile = ensureProfile(entry.name);
      profile.games += 1;
      profile.lastDelta = 0;
      profile.lastPlayedAt = Date.now();
      entry.player.lastDelta = 0;
    }

    recordMatch({
      mode: "competitive",
      roomCode: room.code,
      word: room.targetWord,
      outcome: "draw",
      players: standings.map((entry) => ({
        name: entry.name,
        place: entry.place,
        attempts: entry.attempts,
        before: ensureProfile(entry.name).rating,
        after: ensureProfile(entry.name).rating,
        delta: 0
      }))
    });
    saveLeaderboard();
    return;
  }

  room.outcome = "ranked";
  room.solverId = standings[0]?.playerId || null;

  const winnerSlots = COMPETITIVE_WIN_SLOTS[standings.length] || 1;
  const winners = standings.slice(0, winnerSlots);
  const losers = standings.slice(winnerSlots);
  const winnerAverage = averageRating(winners);
  const loserAverage = averageRating(losers);
  const historyPlayers = [];

  for (const entry of standings) {
    const profile = ensureProfile(entry.name);
    const before = profile.rating;
    const isWinner = winners.some((winner) => winner.playerId === entry.playerId);
    const delta = isWinner
      ? competitivePointDelta(before, loserAverage, 1)
      : -competitivePointDelta(before, winnerAverage, -1);
    const appliedDelta = applyRatingDelta(profile, delta);

    profile.games += 1;
    profile.wins += isWinner ? 1 : 0;
    profile.solves += entry.solved ? 1 : 0;
    profile.lastDelta = appliedDelta;
    profile.lastPlayedAt = Date.now();
    entry.player.lastDelta = appliedDelta;

    historyPlayers.push({
      name: entry.name,
      place: entry.place,
      solved: entry.solved,
      attempts: entry.attempts,
      before,
      after: profile.rating,
      delta: appliedDelta
    });
  }

  recordMatch({
    mode: "competitive",
    roomCode: room.code,
    word: room.targetWord,
    outcome: "ranked",
    winners: historyPlayers.filter((entry) => entry.delta > 0),
    losers: historyPlayers.filter((entry) => entry.delta < 0),
    players: historyPlayers
  });
  saveLeaderboard();
}

function finishGame(room, outcome, solverId) {
  room.status = "finished";
  room.outcome = outcome;
  room.solverId = solverId;
  room.finishedAt = Date.now();

  if (room.mode === "duel") {
    finishDuelGame(room, outcome, solverId);
    openNextRoundVote(room);
    return;
  }

  if (room.mode === "competitive") {
    finishCompetitiveGame(room);
    openNextRoundVote(room);
    return;
  }

  if (room.mode === "solo") {
    for (const player of room.players.values()) {
      player.lastDelta = 0;
    }
    return;
  }

  const attemptsUsed = room.guesses.length;

  for (const player of room.players.values()) {
    const profile = ensureProfile(player.name);
    const madeGuesses = room.guesses.filter((guess) => guess.playerId === player.id).length;
    let delta = outcome === "won" ? 24 + (MAX_ATTEMPTS - attemptsUsed) * 6 : -12;

    delta += Math.min(madeGuesses * 2, 10);

    if (player.id === solverId) {
      delta += 40;
    }

    if (madeGuesses === 0) {
      delta -= 8;
    }

    delta = Math.max(-30, Math.min(90, delta));
    const appliedDelta = applyRatingDelta(profile, delta);
    profile.games += 1;
    profile.wins += outcome === "won" ? 1 : 0;
    profile.solves += player.id === solverId ? 1 : 0;
    profile.lastDelta = appliedDelta;
    profile.lastPlayedAt = Date.now();
    player.lastDelta = appliedDelta;
  }

  saveLeaderboard();
  openNextRoundVote(room);
}

function leaveRoom(room, playerId) {
  const player = room.players.get(playerId);

  if (!player) {
    return;
  }

  if (room.status === "lobby" || room.status === "finished") {
    room.players.delete(playerId);
  } else {
    player.online = false;
    player.lastSeenAt = Date.now();
  }
}

function publicVote(room, viewerId) {
  if (!room.vote) {
    return null;
  }

  pruneVote(room);

  return {
    type: room.vote.type,
    approvals: room.vote.approvals.size,
    total: room.players.size,
    hasVoted: Boolean(viewerId && room.vote.approvals.has(viewerId)),
    endsAt: room.vote.endsAt || null
  };
}

function publicRoom(room, viewerId = null) {
  const guessesByPlayer = new Map();
  const isCompetitive = room.mode === "competitive";
  const isPersonal = usesPersonalBoards(room);
  const viewerIsPlayer = Boolean(viewerId && room.players.has(viewerId));
  const standings = isCompetitive ? competitiveStandings(room) : [];
  const standingsByPlayer = new Map(standings.map((entry) => [entry.playerId, entry]));
  const viewerBoard = isPersonal && viewerIsPlayer ? competitiveBoard(room, viewerId) : null;
  const publicGuesses = isPersonal ? viewerBoard?.guesses || [] : room.guesses;
  const attemptsUsed = isPersonal ? publicGuesses.length : room.guesses.length;

  for (const guess of room.guesses) {
    guessesByPlayer.set(guess.playerId, (guessesByPlayer.get(guess.playerId) || 0) + 1);
  }

  return {
    code: room.code,
    mode: room.mode || "coop",
    status: room.status,
    viewerInRoom: !viewerId || viewerIsPlayer,
    round: room.round,
    minPlayers: room.minPlayers || MIN_PLAYERS,
    maxPlayers: room.maxPlayers || MAX_PLAYERS,
    maxAttempts: MAX_ATTEMPTS,
    attemptsLeft: Math.max(0, MAX_ATTEMPTS - attemptsUsed),
    targetWord: room.status === "finished" ? room.targetWord : null,
    outcome: room.outcome,
    solverId: room.solverId,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
    countdown: room.countdown
      ? {
          type: room.countdown.type,
          endsAt: room.countdown.endsAt
        }
      : null,
    vote: publicVote(room, viewerId),
    myBoard: viewerBoard
      ? {
          guesses: viewerBoard.guesses.length,
          solved: Boolean(viewerBoard.solvedAt),
          solvedOrder: viewerBoard.solvedOrder,
          finished: viewerBoard.finished,
          exhausted: viewerBoard.exhausted
        }
      : null,
    players: Array.from(room.players.values()).map((player) => {
      const profile = ensureProfile(player.name);
      const standing = standingsByPlayer.get(player.id);

      return {
        id: player.id,
        name: player.name,
        online: player.online,
        rating: profile.rating,
        rank: rankTitle(profile.rating),
        guesses: isPersonal ? competitiveBoard(room, player.id).guesses.length : guessesByPlayer.get(player.id) || 0,
        lastDelta: player.lastDelta,
        board: isCompetitive && standing
          ? {
              place: standing.place,
              solved: standing.solved,
              solvedOrder: standing.solvedOrder,
              finished: standing.finished,
              exhausted: standing.exhausted,
              attempts: standing.attempts,
              progress: standing.progress
            }
          : null
      };
    }),
    guesses: publicGuesses.map((guess) => ({
      id: guess.id,
      playerId: guess.playerId,
      playerName: guess.playerName,
      word: guess.word,
      tiles: guess.tiles,
      createdAt: guess.createdAt
    })),
    leaderboard: leaderboardList(8),
    matchHistory: matchHistoryList(8)
  };
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    ...CORS_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;

      if (body.length > 1_000_000) {
        reject(httpError(413, "İstek çok büyük."));
        request.destroy();
      }
    });

    request.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }

      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(httpError(400, "Geçersiz JSON gövdesi."));
      }
    });

    request.on("error", reject);
  });
}

function broadcast(room) {
  const clients = clientsByRoom.get(room.code);

  if (!clients) {
    return;
  }

  for (const response of clients) {
    writeEvent(response, "state", publicRoom(room, response.playerId));
  }
}

function writeEvent(response, eventName, payload) {
  response.write(`event: ${eventName}\n`);
  response.write(`data: ${JSON.stringify(payload)}\n\n`);
}

function openEvents(request, response, url) {
  const code = String(url.searchParams.get("room") || "").toLocaleUpperCase("tr-TR");
  const playerId = String(url.searchParams.get("player") || "");
  const room = rooms.get(code);

  if (!room) {
    sendJson(response, 404, { error: "Oda bulunamadı." });
    return;
  }

  response.writeHead(200, {
    ...CORS_HEADERS,
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no"
  });
  response.write(": connected\n\n");
  response.playerId = playerId;

  if (!clientsByRoom.has(room.code)) {
    clientsByRoom.set(room.code, new Set());
  }

  clientsByRoom.get(room.code).add(response);

  if (playerId && room.players.has(playerId)) {
    const key = `${room.code}:${playerId}`;
    connectionCounts.set(key, (connectionCounts.get(key) || 0) + 1);
    room.players.get(playerId).online = true;
    room.players.get(playerId).lastSeenAt = Date.now();
    broadcast(room);
  }

  writeEvent(response, "state", publicRoom(room, playerId));

  request.on("close", () => {
    const clients = clientsByRoom.get(room.code);

    if (clients) {
      clients.delete(response);
    }

    if (playerId && room.players.has(playerId)) {
      const key = `${room.code}:${playerId}`;
      const nextCount = Math.max(0, (connectionCounts.get(key) || 1) - 1);

      if (nextCount === 0) {
        connectionCounts.delete(key);
        room.players.get(playerId).online = false;
        room.players.get(playerId).lastSeenAt = Date.now();
        broadcast(room);
      } else {
        connectionCounts.set(key, nextCount);
      }
    }
  });
}

function serveStatic(response, pathname) {
  const requestedPath = pathname === "/" ? "index.html" : decodeURIComponent(pathname).replace(/^\/+/, "");
  const filePath = path.resolve(PUBLIC_DIR, requestedPath);

  if (filePath !== PUBLIC_DIR && !filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    sendJson(response, 403, { error: "Bu dosyaya erişilemez." });
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      sendJson(response, 404, { error: "Dosya bulunamadı." });
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeType(filePath),
      "Cache-Control": "no-cache"
    });
    response.end(content);
  });
}

function mimeType(filePath) {
  const extension = path.extname(filePath).toLocaleLowerCase("tr-TR");

  return (
    {
      ".html": "text/html; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".svg": "image/svg+xml; charset=utf-8"
    }[extension] || "application/octet-stream"
  );
}

async function handleApi(request, response, url) {
  const parts = url.pathname.split("/").filter(Boolean);

  if (request.method === "GET" && url.pathname === "/api/health") {
    sendJson(response, 200, { ok: true, rooms: rooms.size });
    return true;
  }

  if (request.method === "GET" && url.pathname === "/api/leaderboard") {
    sendJson(response, 200, { leaderboard: leaderboardList(20) });
    return true;
  }

  if (request.method === "GET" && url.pathname === "/api/history") {
    sendJson(response, 200, { matchHistory: matchHistoryList(20) });
    return true;
  }

  if (request.method === "POST" && parts[0] === "api" && parts[1] === "rooms" && parts.length === 2) {
    const body = await readJson(request);
    const { room, player } = createRoom(body.name, { mode: body.mode, solo: body.solo });
    broadcast(room);
    sendJson(response, 201, { playerId: player.id, room: publicRoom(room, player.id) });
    return true;
  }

  if (parts[0] !== "api" || parts[1] !== "rooms" || parts.length < 3) {
    return false;
  }

  const code = String(parts[2] || "").toLocaleUpperCase("tr-TR");
  const action = parts[3] || "";
  const room = rooms.get(code);

  if (!room) {
    throw httpError(404, "Oda bulunamadı.");
  }

  if (request.method === "GET" && parts.length === 3) {
    sendJson(response, 200, { room: publicRoom(room, url.searchParams.get("player")) });
    return true;
  }

  if (request.method !== "POST") {
    throw httpError(405, "Bu işlem için POST kullanılmalı.");
  }

  const body = await readJson(request);

  if (action === "join") {
    const player = addPlayer(room, body.name, body.playerId);
    onRoomMembershipChanged(room);
    broadcast(room);
    sendJson(response, 200, { playerId: player.id, room: publicRoom(room, player.id) });
    return true;
  }

  if (action === "start") {
    requestRoomStart(room, body.playerId);
    broadcast(room);
    sendJson(response, 200, { room: publicRoom(room, body.playerId) });
    return true;
  }

  if (action === "guess") {
    submitGuess(room, body.playerId, body.guess);
    broadcast(room);
    sendJson(response, 200, { room: publicRoom(room, body.playerId) });
    return true;
  }

  if (action === "leave") {
    leaveRoom(room, body.playerId);
    onRoomMembershipChanged(room);
    broadcast(room);
    sendJson(response, 200, { ok: true });
    return true;
  }

  throw httpError(404, "Bilinmeyen oda işlemi.");
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);

  try {
    if (request.method === "OPTIONS") {
      response.writeHead(204, CORS_HEADERS);
      response.end();
      return;
    }

    if (request.method === "GET" && url.pathname === "/events") {
      openEvents(request, response, url);
      return;
    }

    if (url.pathname.startsWith("/api/")) {
      const handled = await handleApi(request, response, url);

      if (handled) {
        return;
      }
    }

    if (request.method === "GET") {
      serveStatic(response, url.pathname);
      return;
    }

    throw httpError(404, "Rota bulunamadı.");
  } catch (error) {
    const status = error.status || 500;
    const message = status === 500 ? "Sunucuda beklenmeyen bir hata oluştu." : error.message;

    if (status === 500) {
      console.error(error);
    }

    sendJson(response, status, { error: message });
  }
});

setInterval(() => {
  for (const clients of clientsByRoom.values()) {
    for (const response of clients) {
      response.write(": ping\n\n");
    }
  }
}, 25_000);

server.listen(PORT, () => {
  console.log(`Turkce Wordle Coop hazir: http://localhost:${PORT}`);
});
