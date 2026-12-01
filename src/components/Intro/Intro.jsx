import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { animate } from 'framer-motion'
import defaultWedding from '../../data/wedding.js'
import Bride from './Bride.jsx'
import Groom from './Groom.jsx'
import { ArchFrame, HeartIcon, InnerArch, Lantern, SharedDefs, Tassel } from './StageArt.jsx'
import { VOCAL_AT, music } from '../Music/useMusic.js'
import './Intro.css'

/*
  Cinematic intro (follows the song's clock):
    0.0   stage fades in, Bismillah glows
    0.15  bride walks in from the left and groom from the right, together (1.4× pace)
    +3.1  they meet at centre – shy blush + heart pop
    +0.8  he offers his hand
    +0.4  she takes it – hearts float up
    +0.6  hand in hand they walk to the rope, same pace as the entry
    +1.0  groom reaches up and tugs the rope
          curtain rises (curtainAt) → names + golden shower
    +1.9  curtain fully open – the song's first sung line starts right then (vocalAt)
    +1.6  pause on the open stage → overlay fades out → onComplete()
  The song plays from the top at normal speed; the timeline is fitted so the
  curtain is fully open at VOCAL_AT, as its instrumental opening ends.
*/

// Pose of every character for each phase. Arm values map to CSS rules on
// .intro-arm-{l,r}[data-a=…]  (see Intro.css). `walk` is true (both) or 'g' / 'b'.
const POSES = {
  ready: { b: ['rest', 'rest'], g: ['rest', 'rest'], names: true },
  walk: { b: ['swing', 'swing'], g: ['swing', 'swing'], walk: true, names: true },
  meet: { b: ['shy', 'shy'], g: ['rest', 'rest'], blush: true, names: true },
  offer: { b: ['shy', 'shy'], g: ['hold', 'rest'], blush: true },
  hold: { b: ['rest', 'hold'], g: ['hold', 'rest'], blush: true },
  together: { b: ['swing', 'hold'], g: ['hold', 'swing'], walk: true, blush: true },
  reach: { b: ['shy', 'shy'], g: ['rest', 'reach'], blush: true },
  pull: { b: ['rest', 'rest'], g: ['rest', 'reach'], tug: true, blush: true },
  reveal: { b: ['rest', 'rest'], g: ['cheer', 'cheer'], hop: true, blush: true },
  outro: { b: ['rest', 'rest'], g: ['cheer', 'cheer'], blush: true },
}
const ORDER = Object.keys(POSES)

// Tiny deterministic PRNG so decorations are stable between renders.
function rng(seed) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const LANTERNS = [
  { x: '7%', len: '22vh', delay: '0s', dur: '3.6s' },
  { x: '19%', len: '10vh', delay: '-1.2s', dur: '3.1s' },
  { x: '80%', len: '12vh', delay: '-0.6s', dur: '3.4s' },
]

export default function Intro({ data, onComplete }) {
  const w = data || defaultWedding
  const groomName = w?.groom?.name || 'Groom'
  const brideName = w?.bride?.name || 'Bride'
  const bismillah = w?.bismillah || 'بِسْمِ ٱللَّٰهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ'
  const dateLabel = w?.nikkah?.dateLabel || ''

  const [reduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  )
  const [phase, setPhase] = useState('ready')
  const [center, setCenter] = useState(0) // couple centre (px from stage centre) for heart effects

  const rootRef = useRef(null)
  const stageRef = useRef(null)
  const brideRef = useRef(null)
  const groomRef = useRef(null)
  const ropeRef = useRef(null)
  const curtLRef = useRef(null)
  const curtRRef = useRef(null)

  // onComplete guard – survives StrictMode double effects and Skip races.
  const doneRef = useRef(false)
  const onCompleteRef = useRef(onComplete)
  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])
  const finish = useCallback(() => {
    if (doneRef.current) return
    doneRef.current = true
    onCompleteRef.current?.()
  }, [])

  const skippingRef = useRef(false)
  const skip = useCallback(() => {
    if (doneRef.current || skippingRef.current) return
    skippingRef.current = true
    const el = rootRef.current
    if (!el) return finish()
    animate(el, { opacity: 0 }, { duration: 0.35, ease: 'easeOut' }).finished.then(finish, finish)
    setTimeout(finish, 600) // belt & braces
  }, [finish])

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && skip()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [skip])

  // ---------------------------------------------------------------- sequence
  useEffect(() => {
    let cancelled = false
    const timers = new Set()
    const anims = new Set()

    const wait = (ms) =>
      new Promise((resolve) => {
        const id = setTimeout(() => {
          timers.delete(id)
          resolve()
        }, ms)
        timers.add(id)
      })
    const go = (el, keyframes, options) => {
      if (!el || cancelled) return Promise.resolve()
      const a = animate(el, keyframes, options)
      anims.add(a)
      return a.finished.catch(() => {})
    }
    const setX = (el, x) => go(el, { x }, { duration: 0 })
    const stage = (p) => !cancelled && setPhase(p)

    const run = async () => {
      const st = stageRef.current
      const bride = brideRef.current
      const groom = groomRef.current
      const rope = ropeRef.current
      if (!st || !bride || !groom || !rope) return finish()

      const W = st.clientWidth
      const C = bride.offsetWidth || W * 0.4
      const sr = st.getBoundingClientRect()
      const rr = rope.getBoundingClientRect()
      const ropeX = rr.left + rr.width / 2 - (sr.left + sr.width / 2)

      const mc = -W * 0.08 // meeting point (a touch left of centre leaves room to walk to the rope)
      const off = W / 2 + C * 0.75 // fully off-stage
      const hold = C * 0.4 // hand-to-hand spacing for the "hold" arm pose
      const gx = ropeX - C * 0.315 // groom x that puts his raised right hand on the tassel
      const bx = gx - hold * 2

      setCenter(mc)

      if (reduced) {
        setX(bride, mc - hold)
        setX(groom, mc + hold)
        stage('hold')
        await wait(350)
        if (cancelled) return
        go(curtLRef.current, { opacity: 0 }, { duration: 0.6 })
        go(curtRRef.current, { opacity: 0 }, { duration: 0.6 })
        stage('reveal')
        await wait(1700)
        if (cancelled) return
        await go(rootRef.current, { opacity: 0 }, { duration: 0.5 })
        if (!cancelled) finish()
        return
      }

      // The timeline follows the song (see useMusic.js) so its first sung line
      // lands exactly on the curtain rise. Until the song is
      // audible (it starts a moment after the gate fades) the intro holds at 0;
      // if it never starts (no file / synth fallback) a wall clock takes over.
      // If the song pauses or stalls midway, the timeline carries on smoothly from
      // its last position on the wall clock instead of jumping.
      const startWall = performance.now()
      const HOLD = 0.4
      let lastT = null
      let lastWall = 0
      const getAudioTime = () => {
        const now = performance.now()
        const t = music.introClock()
        if (t != null && (lastT == null || t >= lastT - 0.25)) {
          lastT = t
          lastWall = now
          return t
        }
        if (lastT != null) return lastT + (now - lastWall) / 1000
        return Math.max(0, (now - startWall) / 1000 - HOLD)
      }

      const waitAudio = (targetSec) =>
        new Promise((resolve) => {
          const check = () => {
            if (cancelled) return resolve()
            if (getAudioTime() >= targetSec) return resolve()
            requestAnimationFrame(check)
          }
          const remainingMs = Math.max(16, (targetSec - getAudioTime()) * 1000)
          const id = setTimeout(resolve, remainingMs + 350)
          timers.add(id)
          requestAnimationFrame(check)
        })

      setX(bride, -off)
      setX(groom, off)

      // Timeline (s). The song plays from the top at normal speed; everything is fitted
      // so the curtain is fully open at VOCAL_AT, as the instrumental opening ends and
      // the first sung line begins. Entry walk: 1.4× quicker than the original 4.4 s.
      // The hand-in-hand walk keeps the entry pace where it fits (same step cycle, see
      // Intro.css); spare time lengthens the hand-holding moment a little, missing time
      // quickens the walk to the rope.
      const walkStart = 0.15 // they step in straight after the doors open
      const ENTRY = 4.4 / 1.4
      const ROPE = 1.0 // reach + pull
      const CURTAIN_RISE = 1.9 // both halves fully up (1.8 s + 0.1 s stagger)
      const BASE_MOMENT = 0.8 + 0.4 + 0.6 // meet + offer + take hand
      const pace = (off - hold) / ENTRY // average entry distance of bride & groom per second
      const room = VOCAL_AT - CURTAIN_RISE - ROPE - ENTRY - walkStart // for moment + walk to rope
      // walk to the rope: entry pace if it fits (min 1 s); the hand-holding moment
      // takes the rest (never shorter than 80% of its usual length)
      let togetherLen = Math.max(1.0, Math.abs(bx - (mc - hold)) / pace)
      togetherLen = Math.max(1.0, Math.min(togetherLen, room - BASE_MOMENT * 0.8))
      const stretch = Math.max(0.8, (room - togetherLen) / BASE_MOMENT)
      const MEET = 0.8 * stretch
      const OFFER = 0.4 * stretch
      const TAKE = 0.6 * stretch
      const curtainAt = walkStart + ENTRY + MEET + OFFER + TAKE + togetherLen + ROPE
      const vocalAt = curtainAt + CURTAIN_RISE // == VOCAL_AT: curtain fully open as the vocals start
      music.alignIntro(vocalAt)

      // stage fades in, Bismillah appears
      await waitAudio(walkStart)
      if (cancelled) return

      const T_WALK_END = walkStart + ENTRY
      const T_OFFER = T_WALK_END + MEET
      const T_HOLD = T_OFFER + OFFER
      const T_TOGETHER = T_HOLD + TAKE
      const T_REACH = curtainAt - 1.0
      const T_PULL = curtainAt - 0.5

      // 1. Both walk in at the same time – bride from the left, groom from the right
      stage('walk')
      const walkDur = Math.max(1.2, T_WALK_END - getAudioTime())
      const walkIn = { duration: walkDur, ease: [0.35, 0.15, 0.45, 1] }
      go(bride, { x: [-off, mc - hold] }, walkIn)
      go(groom, { x: [off, mc + hold] }, walkIn)
      await waitAudio(T_WALK_END)
      if (cancelled) return

      // 2. They look at each other – shy blush + heart pop
      stage('meet')
      await waitAudio(T_OFFER)
      if (cancelled) return

      // 3. He offers his hand
      stage('offer')
      await waitAudio(T_HOLD)
      if (cancelled) return

      // 4. She takes it – hand in hand, hearts float up
      stage('hold')
      await waitAudio(T_TOGETHER)
      if (cancelled) return

      // 5. Walk together to the rope, hand in hand, at the same pace as the entry walk
      stage('together')
      const togetherDur = Math.max(1.2, T_REACH - getAudioTime())
      const together = { duration: togetherDur, ease: [0.35, 0.15, 0.45, 1] }
      go(bride, { x: bx }, together)
      go(groom, { x: gx }, together)
      await waitAudio(T_REACH)
      if (cancelled) return

      // 6. Reach for the tassel
      stage('reach')
      await waitAudio(T_PULL)
      if (cancelled) return

      // 7. Tug the rope
      stage('pull')
      await waitAudio(curtainAt)
      if (cancelled) return

      // 8. CURTAIN RISES. Its speed is set from the song's actual position right now,
      //    so it is fully open exactly when the vocals start – even if the animation
      //    ran a little ahead of or behind the music. It leaves the top of the screen
      //    with some speed (no slow creep at the end), so "fully open" is a clear moment.
      const riseLen = Math.min(2.6, Math.max(0.9, vocalAt - getAudioTime()))
      const riseEase = ['easeOut', [0.4, 0, 0.85, 0.9]]
      go(curtLRef.current, { y: ['0%', '3%', '-104%'] }, { duration: riseLen, times: [0, 0.12, 1], ease: riseEase })
      go(
        curtRRef.current,
        { y: ['0%', '3%', '-104%'] },
        { duration: riseLen - 0.1, delay: 0.1, times: [0, 0.12, 1], ease: riseEase },
      )
      await wait(300)
      if (cancelled) return

      // 9. Reveal celebration at full normal energy (golden shower, radiant rays, glowing names)
      stage('reveal')
      // (cue() is a no-op at normal speed; it only starts the song if it never did)
      await waitAudio(vocalAt - 0.45)
      if (cancelled) return
      music.cue()
      await waitAudio(vocalAt + 1.6) // vocals begin with the open curtain; stay on it 1.6 s
      if (cancelled) return

      // 10. Fade / zoom out to the details page while music continues seamlessly
      stage('outro')
      go(stageRef.current, { scale: 1.08 }, { duration: 0.55, ease: [0.4, 0, 0.2, 1] })
      await go(rootRef.current, { opacity: 0 }, { duration: 0.45, ease: 'easeIn' })
      if (!cancelled) finish()
    }

    run()

    return () => {
      cancelled = true
      timers.forEach(clearTimeout)
      timers.clear()
      anims.forEach((a) => a.stop())
      anims.clear()
    }
  }, [reduced, finish])

  // ------------------------------------------------------------- decoration
  const bokeh = useMemo(() => {
    const r = rng(7)
    return Array.from({ length: 16 }, () => ({
      left: `${(r() * 96 + 2).toFixed(1)}%`,
      top: `${(r() * 66 + 2).toFixed(1)}%`,
      '--s': `${(4 + r() * 10).toFixed(1)}px`,
      '--d': `${(-r() * 4).toFixed(2)}s`,
      '--t': `${(2.6 + r() * 2.6).toFixed(2)}s`,
    }))
  }, [])

  const hearts = useMemo(() => {
    const r = rng(42)
    const colors = ['#e8b4b8', '#c97b84', '#f2899a', '#d4af6a', '#fbd3d8']
    return Array.from({ length: 13 }, (_, i) => ({
      '--dx': `${((r() - 0.5) * 1.1).toFixed(2)}`,
      '--rise': `${(0.55 + r() * 0.5).toFixed(2)}`,
      '--sz': `${(0.06 + r() * 0.05).toFixed(3)}`,
      '--rot': `${((r() - 0.5) * 50).toFixed(0)}deg`,
      animationDelay: `${(r() * 0.7).toFixed(2)}s`,
      animationDuration: `${(1.7 + r() * 0.8).toFixed(2)}s`,
      color: colors[i % colors.length],
    }))
  }, [])

  const shower = useMemo(() => {
    const r = rng(99)
    const colors = ['#d4af6a', '#e9d5a6', '#fbf6ec', '#f3d999', '#e8b4b8']
    return Array.from({ length: 30 }, (_, i) => ({
      left: `${(r() * 100).toFixed(1)}%`,
      width: `${(4 + r() * 5).toFixed(1)}px`,
      '--drift': `${((r() - 0.5) * 60).toFixed(0)}px`,
      '--spin': `${(180 + r() * 540).toFixed(0)}deg`,
      animationDelay: `${(r() * 2).toFixed(2)}s`,
      animationDuration: `${(2.6 + r() * 1.6).toFixed(2)}s`,
      background: colors[i % colors.length],
      borderRadius: i % 3 === 0 ? '50%' : '1px',
    }))
  }, [])

  const idx = ORDER.indexOf(phase)
  const p = POSES[phase]
  const showHearts = idx >= ORDER.indexOf('hold') && idx <= ORDER.indexOf('together')
  const revealed = idx >= ORDER.indexOf('reveal')

  const charInner = (who) => {
    const isGroom = who === 'g'
    const [armL, armR] = p[who]
    const walking = p.walk === true || p.walk === who
    const dip = p.tug && isGroom ? 'tug' : p.hop && isGroom ? 'hop' : 'none' // bride stays still at the reveal
    const Comp = isGroom ? Groom : Bride
    return (
      <>
        <span className="intro-shadow" />
        <div className="intro-lean" data-lean={p.lean || 'none'}>
          <div className={`intro-bob${walking ? ' is-walking' : ''}`}>
            <div className="intro-dip" data-dip={dip}>
              <Comp armL={armL} armR={armR} walking={walking} blush={!!p.blush} />
            </div>
          </div>
        </div>
        <span className={`intro-name${p.names ? ' is-on' : ''}`}>{isGroom ? groomName : brideName}</span>
      </>
    )
  }

  return (
    <div
      ref={rootRef}
      className={`intro-root intro-phase-${phase}${reduced ? ' is-reduced' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${groomName} and ${brideName} wedding invitation intro`}
    >
      <SharedDefs />
      <div className="intro-stage" ref={stageRef}>
        {/* back wall revealed when the curtain rises */}
        <div className={`intro-reveal${revealed ? ' is-on' : ''}`}>
          <div className="intro-reveal-rays" />
          <div className="intro-reveal-glow" />
          <InnerArch />
          <div className="intro-title">
            <p className="intro-title-names">
              <span>{groomName}</span>
              <HeartIcon className="intro-title-heart" />
              <span>{brideName}</span>
            </p>
            <p className="intro-title-sub">We&rsquo;re getting married</p>
            {dateLabel && <p className="intro-title-date">{dateLabel}</p>}
          </div>
        </div>

        {/* velvet curtain (two halves) */}
        <div className="intro-curtain intro-curtain-l" ref={curtLRef} />
        <div className="intro-curtain intro-curtain-r" ref={curtRRef} />

        <ArchFrame />
        <div className="intro-floor" />

        <div className="intro-bokeh" aria-hidden="true">
          {bokeh.map((s, i) => (
            <i key={i} style={s} />
          ))}
        </div>

        {LANTERNS.map((l, i) => (
          <div
            key={i}
            className="intro-lantern"
            style={{ left: l.x, '--len': l.len, animationDelay: l.delay, animationDuration: l.dur }}
            aria-hidden="true"
          >
            <span className="intro-lantern-string" />
            <span className="intro-lantern-body">
              <span className="intro-lantern-glow" />
              <Lantern />
            </span>
          </div>
        ))}

        <div className="intro-rope" ref={ropeRef} data-tug={phase === 'pull' ? 'on' : 'off'} aria-hidden="true">
          <span className="intro-rope-cord" />
          <Tassel />
        </div>

        <div className="intro-lane">
          <div className="intro-char intro-char-groom" ref={groomRef}>
            {charInner('g')}
          </div>
          <div className="intro-char intro-char-bride" ref={brideRef}>
            {charInner('b')}
          </div>

          {phase === 'meet' && (
            <span className="intro-pop" style={{ left: `calc(50% + ${center}px)` }}>
              <HeartIcon />
            </span>
          )}
          {showHearts && (
            <div className="intro-hearts" style={{ left: `calc(50% + ${center}px)` }} aria-hidden="true">
              {hearts.map((h, i) => (
                <span key={i} className="intro-heart" style={h}>
                  <HeartIcon />
                </span>
              ))}
            </div>
          )}
        </div>

        <p className="intro-bismillah" lang="ar" dir="rtl">
          {bismillah}
        </p>

        {revealed && !reduced && (
          <div className="intro-shower" aria-hidden="true">
            {shower.map((s, i) => (
              <i key={i} style={s} />
            ))}
          </div>
        )}
      </div>

      <button type="button" className="intro-skip" onClick={skip}>
        Skip <span aria-hidden="true">&rsaquo;</span>
      </button>
    </div>
  )
}
