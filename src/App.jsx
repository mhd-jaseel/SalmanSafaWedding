import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { wedding } from './data/wedding.js'
import Gate from './components/Gate/Gate.jsx'
import { GATE_OPEN_MS, GATE_OPEN_REDUCED_MS } from './components/Gate/timing.js'
import { playDoorOpen, prepareDoorSound } from './components/Gate/doorSound.js'
import { music } from './components/Music/useMusic.js'
import { musicSrc, preloadAll } from './preload.js'

// ---------------------------------------------------------------------------
// Loading strategy
//  • The first bundle only contains React + the Gate (opening screen) + music
//    engine, so the opening screen paints fast.
//  • Everything heavy (details page, framer-motion) lives in separate chunks;
//    they, the fonts and the song are all downloaded while the loader is up,
//    so nothing stalls after it fades.
// ---------------------------------------------------------------------------
// Once a chunk has been downloaded its component is kept here and rendered
// directly — React.lazy would otherwise still suspend for a frame on first use.
const ready = {}
const keep = (key, load) => () =>
  load().then((m) => {
    ready[key] = m.default
    return m
  })
const loadDetails = keep('details', () => import('./components/Details/Details.jsx'))
const loadToggle = keep('toggle', () => import('./components/Music/MusicToggle.jsx'))
const LazyDetails = lazy(loadDetails)
const LazyToggle = lazy(loadToggle)

// Everything is downloaded up front behind the loader (see src/preload.js),
// so after it fades nothing waits on the network again.
let preloadStarted = false
const startPreload = () => {
  if (preloadStarted) return
  preloadStarted = true
  preloadAll({
    chunks: [loadDetails, loadToggle],
    music: wedding.music,
    doorSound: wedding.doorSound,
  }).then(() => {
    // build the synthesized door sound now, so the tap itself stays instant
    const ric = window.requestIdleCallback || ((f) => setTimeout(f, 200))
    ric(prepareDoorSound)
  })
}

// Shown only if a piece somehow still isn't ready (e.g. the safety cap hit on a very slow network).
const Waiting = () => (
  <div className="app-loading" role="status" aria-label="Loading">
    <span className="app-loading-ring" aria-hidden="true" />
  </div>
)

// Stages: 'gate' -> 'details'
// The doors open straight onto the auto-scrolling invitation, with the song.
// Add ?skip=1 to the URL to jump straight to the details page (testing).
const SKIP =
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('skip')

const GATE_FADE_MS = 450

export default function App() {
  const Details = ready.details || LazyDetails
  const MusicToggle = ready.toggle || LazyToggle
  const [stage, setStage] = useState(SKIP ? 'details' : 'gate')
  const [gateMounted, setGateMounted] = useState(!SKIP)

  // Download the whole site behind the loader, then reveal the Gate.
  useEffect(startPreload, [])

  // Called synchronously inside the tap on the gate -> audio is unlocked.
  // The song starts from the top the moment the doors have opened.
  const startMusic = useCallback(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const delay = (reduce ? GATE_OPEN_REDUCED_MS : GATE_OPEN_MS) + 50
    music.start(musicSrc(wedding.music), { delay })
    // door-opening sound, on the audio context the tap just unlocked
    playDoorOpen(music.ctx)
  }, [])

  const handleGateOpen = useCallback(() => {
    music.start(musicSrc(wedding.music)) // no-op if already started by onTap
    window.scrollTo(0, 0)
    setStage('details')
    setTimeout(() => setGateMounted(false), GATE_FADE_MS + 50)
  }, [])

  // ?skip=1 : start music on the first tap anywhere.
  useEffect(() => {
    if (!SKIP) return
    const events = ['click', 'touchend', 'keydown']
    const once = () => {
      music.start(musicSrc(wedding.music))
      events.forEach((e) => window.removeEventListener(e, once))
    }
    events.forEach((e) => window.addEventListener(e, once))
    return () => events.forEach((e) => window.removeEventListener(e, once))
  }, [])

  return (
    <>
      {stage !== 'gate' && (
        <Suspense fallback={<Waiting />}>
          <Details data={wedding} autoScroll={stage === 'details'} />
        </Suspense>
      )}

      {gateMounted && (
        <div className={`app-gate${stage !== 'gate' ? ' is-leaving' : ''}`}>
          <Gate data={wedding} onTap={startMusic} onOpen={handleGateOpen} />
        </div>
      )}

      {stage !== 'gate' && (
        <Suspense fallback={null}>
          <MusicToggle src={wedding.music} />
        </Suspense>
      )}
    </>
  )
}
