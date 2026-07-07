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
  const mode = isSolo ? "solo" : isDuel ? "duel" : "coop";
  const code = uniqueRoomCode();
  const room = {
    code,
    mode,
    minPlayers: isSolo ? SOLO_MIN_PLAYERS : DUEL_PLAYERS,
    maxPlayers: isSolo ? SOLO_MIN_PLAYERS : isDuel ? DUEL_PLAYERS : MAX_PLAYERS,
    status: "lobby",
    players: new Map(),
    guesses: [],
    targetWord: null,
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

  const previousTarget = room.targetWord;
  let target = randomTargetWord();

  if (TARGET_WORDS.length > 1) {
    while (target === previousTarget) {
      target = randomTargetWord();
    }
  }

  room.status = "playing";
  room.guesses = [];
  room.targetWord = target;
  room.outcome = null;
  room.solverId = null;
  room.startedAt = Date.now();
  room.finishedAt = null;
  room.round += 1;

  for (const player of room.players.values()) {
    player.lastDelta = null;
  }
}

function randomTargetWord() {
  const fixedTarget = normalizeGuess(process.env.FIXED_TARGET_WORD || "");

  if (TARGET_WORDS.includes(fixedTarget)) {
    return fixedTarget;
  }

  return TARGET_WORDS[Math.floor(Math.random() * TARGET_WORDS.length)];
}

function submitGuess(room, playerId, rawGuess) {
  if (room.status !== "playing") {
    throw httpError(409, "Bu odada şu an aktif oyun yok.");
  }

  const player = room.players.get(playerId);

  if (!player) {
    throw httpError(403, "Bu odada oyuncu olarak görünmüyorsun.");
  }

  if (room.guesses.length >= MAX_ATTEMPTS) {
    throw httpError(409, "Tahmin hakkı kalmadı.");
  }

  const word = validateGuess(rawGuess);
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
  const attemptsUsed = room.guesses.length;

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

function finishGame(room, outcome, solverId) {
  room.status = "finished";
  room.outcome = outcome;
  room.solverId = solverId;
  room.finishedAt = Date.now();

  if (room.mode === "duel") {
    finishDuelGame(room, outcome, solverId);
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
}

function leaveRoom(room, playerId) {
  const player = room.players.get(playerId);

  if (!player) {
    return;
  }

  if (room.status === "lobby") {
    room.players.delete(playerId);
  } else {
    player.online = false;
    player.lastSeenAt = Date.now();
  }
}

function publicRoom(room) {
  const guessesByPlayer = new Map();

  for (const guess of room.guesses) {
    guessesByPlayer.set(guess.playerId, (guessesByPlayer.get(guess.playerId) || 0) + 1);
  }

  return {
    code: room.code,
    mode: room.mode || "coop",
    status: room.status,
    round: room.round,
    minPlayers: room.minPlayers || MIN_PLAYERS,
    maxPlayers: room.maxPlayers || MAX_PLAYERS,
    maxAttempts: MAX_ATTEMPTS,
    attemptsLeft: MAX_ATTEMPTS - room.guesses.length,
    targetWord: room.status === "finished" ? room.targetWord : null,
    outcome: room.outcome,
    solverId: room.solverId,
    startedAt: room.startedAt,
    finishedAt: room.finishedAt,
    players: Array.from(room.players.values()).map((player) => {
      const profile = ensureProfile(player.name);

      return {
        id: player.id,
        name: player.name,
        online: player.online,
        rating: profile.rating,
        rank: rankTitle(profile.rating),
        guesses: guessesByPlayer.get(player.id) || 0,
        lastDelta: player.lastDelta
      };
    }),
    guesses: room.guesses.map((guess) => ({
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

  const payload = publicRoom(room);

  for (const response of clients) {
    writeEvent(response, "state", payload);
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

  writeEvent(response, "state", publicRoom(room));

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
    sendJson(response, 201, { playerId: player.id, room: publicRoom(room) });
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
    sendJson(response, 200, { room: publicRoom(room) });
    return true;
  }

  if (request.method !== "POST") {
    throw httpError(405, "Bu işlem için POST kullanılmalı.");
  }

  const body = await readJson(request);

  if (action === "join") {
    const player = addPlayer(room, body.name, body.playerId);
    broadcast(room);
    sendJson(response, 200, { playerId: player.id, room: publicRoom(room) });
    return true;
  }

  if (action === "start") {
    if (!room.players.has(body.playerId)) {
      throw httpError(403, "Oyunu sadece odadaki oyuncular başlatabilir.");
    }

    startGame(room);
    broadcast(room);
    sendJson(response, 200, { room: publicRoom(room) });
    return true;
  }

  if (action === "guess") {
    submitGuess(room, body.playerId, body.guess);
    broadcast(room);
    sendJson(response, 200, { room: publicRoom(room) });
    return true;
  }

  if (action === "leave") {
    leaveRoom(room, body.playerId);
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
