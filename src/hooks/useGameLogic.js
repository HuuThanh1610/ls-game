import { useCallback, useEffect, useRef, useState } from "react"
import { pairs } from "../data/pairs"
import { fetchLeaderboard, submitScore } from "../services/api"

export const SCREENS = { START: "start", PLAY: "play", RESULT: "result", LEADERBOARD: "leaderboard" }
export const TOTAL_PAIRS = pairs.length
const LEADERBOARD_KEY = "hcm-humanity-leaderboard"
const LEADERBOARD_LIMIT = 30
const NO_DURATION = Number.MAX_SAFE_INTEGER

const shuffle = (items) => [...items].sort(() => Math.random() - 0.5)
const makeCards = () => shuffle(pairs.flatMap((pair, pairId) => [
  { uid: `${pairId}-term`, pairId, type: "term", text: pair.term },
  { uid: `${pairId}-def`, pairId, type: "def", text: pair.def },
]))
const generatePlayerCode = () => String(Math.floor(1000 + Math.random() * 9000))
const generateAttemptId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
const formatDisplayName = (name, code) => `${name.trim()} · #${code}`
const formatPlayerId = (name, code) => `${name.trim().toLocaleLowerCase("vi-VN")}#${code}`
const parsePlayerMeta = (name) => {
  const text = String(name || "").trim()
  const match = text.match(/^(.*?)\s*[·-]\s*#(\d{4})$/)
  if (!match) return { name: text, playerCode: "", playerId: text.toLowerCase() }
  const cleanName = match[1].trim()
  const playerCode = match[2]
  return { name: cleanName, playerCode, playerId: formatPlayerId(cleanName, playerCode) }
}
const normalizeTimestamp = (value) => {
  const text = String(value || "").trim()
  if (!text) return { playedAt: "", date: "", timeLabel: "" }
  const [timeLabelPart = "", stampPart = ""] = text.split(" - ")
  const parts = stampPart.split(" ")
  return {
    playedAt: stampPart || text,
    date: parts.slice(1).join(" ") || stampPart || text,
    timeLabel: timeLabelPart || "",
  }
}
const normalizeDate = (value) => {
  const text = String(value || "").trim()
  if (!text) return ""
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)) return text
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime())
    ? text
    : new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }).format(parsed)
}
const normalizeEntry = (entry, index = 0) => {
  const fallbackStamp = normalizeTimestamp(entry.playedAt ?? entry.timeStamp ?? entry.timeText ?? entry.time)
  const duration = Number(entry.seconds ?? entry.time)
  const hasDuration = Number.isFinite(duration)
  const wrongCountValue = entry.wrongCount ?? entry.mistakes ?? entry.errors
  const hasWrongCount = wrongCountValue !== undefined && Number.isFinite(Number(wrongCountValue))
  const playerMeta = parsePlayerMeta(entry.displayName ?? entry.name)
  return {
    id: entry.id ?? `${playerMeta.playerId || entry.name || "player"}-${entry.date ?? "date"}-${index}`,
    name: entry.name && entry.playerCode ? entry.name : (playerMeta.name || "Ẩn danh"),
    playerCode: entry.playerCode ?? playerMeta.playerCode,
    playerId: playerMeta.playerId || entry.playerId,
    displayName: entry.displayName ?? (playerMeta.playerCode ? formatDisplayName(playerMeta.name, playerMeta.playerCode) : (entry.name ?? "Ẩn danh")),
    wrongCount: hasWrongCount ? Number(wrongCountValue) : 0,
    isLegacy: entry.isLegacy ?? !hasWrongCount,
    seconds: hasDuration ? duration : NO_DURATION,
    timeLabel: hasDuration ? `${duration}s` : (entry.timeLabel ?? fallbackStamp.timeLabel ?? "-"),
    date: normalizeDate(entry.date ?? fallbackStamp.date),
    playedAt: entry.playedAt ?? fallbackStamp.playedAt ?? "",
  }
}
const rankEntries = (entries) => Array.from(entries
  .map((entry, index) => normalizeEntry(entry, index))
  .filter((entry) => !entry.isLegacy)
  .reduce((latest, entry) => latest.set(entry.playerId, entry), new Map())
  .values())
  .sort((a, b) => a.wrongCount - b.wrongCount || a.seconds - b.seconds)
  .slice(0, LEADERBOARD_LIMIT)

export function useGameLogic() {
  const [screen, setScreen] = useState(SCREENS.START)
  const [playerName, setPlayerName] = useState("")
  const [playerCode, setPlayerCode] = useState(() => generatePlayerCode())
  const [cards, setCards] = useState([])
  const [flipped, setFlipped] = useState([])
  const [matched, setMatched] = useState(new Set())
  const [wrongCards, setWrongCards] = useState(new Set())
  const [wrongCount, setWrongCount] = useState(0)
  const [elapsedTime, setElapsedTime] = useState(0)
  const [momentum, setMomentum] = useState(0)
  const [hints, setHints] = useState(0)
  const [paused, setPaused] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [toast, setToast] = useState("")
  const [locked, setLocked] = useState(false)
  const [peeked, setPeeked] = useState(new Set())
  const [leaderboard, setLeaderboard] = useState([])
  const [leaderboardLoading, setLeaderboardLoading] = useState(false)
  const toastTimer = useRef()
  const audioCtxRef = useRef(null)
  const bgmRef = useRef(null)
  const playerNameRef = useRef(playerName)
  const playerCodeRef = useRef(playerCode)
  const attemptIdRef = useRef(generateAttemptId())
  const wrongCountRef = useRef(wrongCount)
  const elapsedTimeRef = useRef(elapsedTime)
  const startedAtRef = useRef(null)
  const pausedAtRef = useRef(null)
  const pausedDurationRef = useRef(0)
  const wasPausedRef = useRef(false)

  useEffect(() => { playerNameRef.current = playerName }, [playerName])
  useEffect(() => { wrongCountRef.current = wrongCount }, [wrongCount])
  useEffect(() => { elapsedTimeRef.current = elapsedTime }, [elapsedTime])

  const getElapsedSeconds = useCallback(() => {
    if (!startedAtRef.current) return elapsedTimeRef.current
    const end = pausedAtRef.current ?? Date.now()
    const seconds = Math.max(0, Math.floor((end - startedAtRef.current - pausedDurationRef.current) / 1000))
    elapsedTimeRef.current = seconds
    return seconds
  }, [])

  useEffect(() => {
    const bgm = new Audio("/assets/coffee-game/bgm-coffee-house-bump.mp3")
    bgm.loop = true
    bgm.preload = "auto"
    bgm.volume = 0.18
    bgmRef.current = bgm

    return () => {
      bgm.pause()
      bgm.src = ""
      bgmRef.current = null
    }
  }, [])

  const playSound = useCallback((kind) => {
    if (!soundEnabled) return
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) return
    const ctx = audioCtxRef.current || new AudioCtx()
    audioCtxRef.current = ctx
    if (ctx.state === "suspended") ctx.resume()
    const osc = ctx.createOscillator(); const gain = ctx.createGain()
    const tones = { flip: [310, .05], correct: [660, .16], wrong: [145, .18], warning: [440, .12], finish: [880, .3] }
    const [frequency, duration] = tones[kind] || tones.flip
    osc.frequency.value = frequency; osc.type = kind === "wrong" ? "sawtooth" : "sine"
    gain.gain.setValueAtTime(.055, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + duration)
    osc.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + duration)
  }, [soundEnabled])

  const startBgm = useCallback(() => {
    if (!soundEnabled || paused) return
    const bgm = bgmRef.current
    if (!bgm) return
    bgm.play().catch(() => {})
  }, [paused, soundEnabled])

  useEffect(() => {
    const bgm = bgmRef.current
    if (!bgm) return
    if (!soundEnabled || paused) {
      bgm.pause()
      return
    }
    bgm.play().catch(() => {})
  }, [paused, screen, soundEnabled])

  useEffect(() => () => {
    audioCtxRef.current?.close()
    bgmRef.current?.pause()
  }, [])

  const notify = useCallback((message) => {
    setToast(message); clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(""), 1800)
  }, [])

  const refreshLeaderboard = useCallback(async () => {
    setLeaderboardLoading(true)
    const local = rankEntries(JSON.parse(localStorage.getItem(LEADERBOARD_KEY) || "[]"))
    let next = []
    try {
      const remote = await fetchLeaderboard()
      if (remote.length) {
        next = rankEntries(remote)
      }
    } catch {
      // Dùng bảng xếp hạng cục bộ khi nguồn Google không khả dụng.
    }

    if (!next.length) next = local

    setLeaderboard(next)
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(next))
    setLeaderboardLoading(false)
    return next
  }, [])

  const saveResult = useCallback((overrides = {}) => {
    const duration = overrides.time ?? getElapsedSeconds()
    const cleanName = playerNameRef.current.trim()
    const currentPlayerCode = playerCodeRef.current
    const completedAt = new Date().toISOString()
    const record = {
      id: attemptIdRef.current,
      playerId: formatPlayerId(cleanName, currentPlayerCode),
      playerCode: currentPlayerCode,
      name: cleanName,
      displayName: formatDisplayName(cleanName, currentPlayerCode),
      wrongCount: overrides.wrongCount ?? wrongCountRef.current,
      seconds: duration,
      timeLabel: `${duration}s`,
      date: new Date().toLocaleDateString("vi-VN"),
      playedAt: new Date().toLocaleString("vi-VN"),
      completedAt,
    }
    const old = JSON.parse(localStorage.getItem(LEADERBOARD_KEY) || "[]")
    const next = rankEntries([...old, record])
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(next))
    setLeaderboard(next)
    submitScore(record)
      .catch(() => {})
      .finally(() => refreshLeaderboard())
  }, [getElapsedSeconds, refreshLeaderboard])

  useEffect(() => {
    if (screen !== SCREENS.PLAY || !startedAtRef.current) return
    if (paused && !wasPausedRef.current) {
      pausedAtRef.current = Date.now()
    } else if (!paused && wasPausedRef.current && pausedAtRef.current) {
      pausedDurationRef.current += Date.now() - pausedAtRef.current
      pausedAtRef.current = null
    }
    wasPausedRef.current = paused
  }, [paused, screen])

  useEffect(() => {
    if (screen !== SCREENS.PLAY || paused) return
    const timer = setInterval(() => setElapsedTime(getElapsedSeconds()), 250)
    return () => clearInterval(timer)
  }, [getElapsedSeconds, paused, screen])

  const prepareGame = useCallback(() => {
    attemptIdRef.current = generateAttemptId()
    startedAtRef.current = Date.now()
    pausedAtRef.current = null
    pausedDurationRef.current = 0
    wasPausedRef.current = false
    wrongCountRef.current = 0
    elapsedTimeRef.current = 0
    setCards(makeCards()); setFlipped([]); setMatched(new Set()); setWrongCards(new Set())
    setWrongCount(0); setElapsedTime(0)
    setMomentum(0); setHints(0); setPaused(false); setLocked(false); setPeeked(new Set()); setScreen(SCREENS.PLAY)
    startBgm()
  }, [startBgm])

  const startGame = useCallback(() => {
    const nextPlayerCode = generatePlayerCode()
    playerCodeRef.current = nextPlayerCode
    setPlayerCode(nextPlayerCode)
    prepareGame()
  }, [prepareGame])

  const replayGame = useCallback(() => {
    prepareGame()
  }, [prepareGame])

  const selectCard = useCallback((card) => {
    if (locked || paused || matched.has(card.pairId) || flipped.some((c) => c.uid === card.uid) || flipped.length >= 2) return
    const next = [...flipped, card]; setFlipped(next)
    playSound("flip")
    if (next.length < 2) return
    setLocked(true)
    const [a, b] = next
    if (a.pairId === b.pairId && a.type !== b.type) {
      setTimeout(() => {
        const nextMatched = new Set(matched).add(a.pairId)
        setMatched(nextMatched)
        setMomentum((v) => { const n = v + 25; if (n >= 100) { setHints((h) => h + 1); notify("Sức mạnh nhân dân — nhận 1 quyền trợ giúp"); return 0 } return n })
        setFlipped([]); setLocked(false); notify("KẾT NỐI ĐÚNG"); playSound("correct")
        if (nextMatched.size === pairs.length) {
          const completedSeconds = getElapsedSeconds()
          const completedWrongCount = wrongCountRef.current
          elapsedTimeRef.current = completedSeconds
          setElapsedTime(completedSeconds)
          setTimeout(() => {
            playSound("finish")
            saveResult({ time: completedSeconds, wrongCount: completedWrongCount })
            setScreen(SCREENS.RESULT)
          }, 600)
        }
      }, 450)
    } else {
      const nextWrongCount = wrongCountRef.current + 1
      wrongCountRef.current = nextWrongCount
      setWrongCards(new Set([a.uid, b.uid])); setWrongCount(nextWrongCount); notify("CHƯA ĐÚNG"); playSound("wrong")
      setTimeout(() => { setWrongCards(new Set()); setFlipped([]); setLocked(false) }, 800)
    }
  }, [flipped, getElapsedSeconds, locked, matched, notify, paused, playSound, saveResult])

  const useHint = useCallback(() => {
    if (!hints || locked) return notify("Hãy tích lũy đầy khí thế trước")
    const unmatched = cards.filter((c) => !matched.has(c.pairId)); if (!unmatched.length) return
    const chosen = unmatched[0].pairId
    setHints((h) => h - 1); setPeeked(new Set(cards.filter((c) => c.pairId === chosen).map((c) => c.uid))); notify("Gợi ý đang mở trong 2 giây")
    setTimeout(() => setPeeked(new Set()), 2000)
  }, [cards, hints, locked, matched, notify])

  return { screen, setScreen, playerName, setPlayerName, playerCode, playerId: playerName.trim() ? formatPlayerId(playerName, playerCode) : "", playerDisplayName: playerName.trim() ? formatDisplayName(playerName, playerCode) : "", cards, flipped, matched, wrongCards, wrongCount, elapsedTime, momentum, hints, paused, setPaused, soundEnabled, setSoundEnabled, rulesOpen, setRulesOpen, toast, locked, peeked, leaderboard, leaderboardLoading, refreshLeaderboard, startGame, replayGame, selectCard, useHint }
}
