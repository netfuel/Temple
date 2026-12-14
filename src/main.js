import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import '@fontsource/ibm-plex-mono/400.css'
import './style.css'
import { createAsciiSweep } from './ascii-sweep.js'

import logoUrl from './assets/temple-logo.svg'
import leaks01 from './assets/light-leaks-01.mp4'
import leaks02 from './assets/light-leaks-02.mp4'

gsap.registerPlugin(SplitText, ScrollTrigger)

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

/* ---------- Assets ---------- */
document.querySelector('.logo__img').src = logoUrl

const sources = { '01': leaks01, '02': leaks02 }
document.querySelectorAll('.backdrop__video').forEach((video) => {
  video.src = sources[video.dataset.src]
  if (!reduceMotion) video.play().catch(() => {})
})

/* ---------- Text reveal ----------
   Each letter goes through 3 instant steps:
   1. solid block (letter + background share a color)
   2. background switches to a second color
   3. background disappears, letter takes the final text color
   Words also drop into place in 3 hard steps. */
const stepDuration = 0.1 // duration of each of the 3 steps
const letterStagger = 0.04 // delay between each letter of a word
const wordStagger = 0.12 // delay between each word
const colorClasses = ['color-1', 'color-2', 'color-3', 'color-4', 'color-5']

// The 3 steps for each letter of a word, staggered along the word
function charSteps(tl, { chars, first, second, hidden, finalColor }) {
  chars.forEach((char, j) => {
    const start = j * letterStagger
    tl.set(char, { opacity: 1, color: first, backgroundColor: first }, start)
    tl.set(char, { backgroundColor: second }, start + stepDuration)
    tl.set(char, { backgroundColor: hidden, color: finalColor }, start + stepDuration * 2)
  })
  return tl
}

let introDone = false

function reveal(elements, master, at) {
  let wordIndex = 0

  elements.forEach((el) => {
    const split = SplitText.create(el, {
      type: 'words, chars',
      wordsClass: 'word',
      charsClass: 'char',
    })
    const finalColor = getComputedStyle(el).color
    const words = []

    split.words.forEach((word) => {
      // Read the color pair from CSS, then clear the word bg so it stays invisible
      word.classList.add(colorClasses[wordIndex % colorClasses.length])
      const style = getComputedStyle(word)
      const first = style.color
      const second = style.backgroundColor
      word.style.backgroundColor = 'transparent'
      const [r, g, b] = gsap.utils.splitColor(second)
      const hidden = `rgba(${r}, ${g}, ${b}, 0)`

      const chars = split.chars.filter((char) => word.contains(char))
      const data = { chars, first, second, hidden, finalColor }
      words.push(data)
      gsap.set(chars, { opacity: 0, color: first, backgroundColor: first })
      gsap.set(word, { yPercent: -20 })

      const tl = gsap.timeline()
      tl.set(word, { yPercent: -9 }, 0.1)
        .set(word, { yPercent: -2 }, 0.2)
        .set(word, { yPercent: 0 }, 0.3)
      charSteps(tl, data)

      master.add(tl, at + wordIndex * wordStagger)
      wordIndex++
    })

    gsap.set(el, { visibility: 'visible' })

    // Links replay the multicolor reveal on hover and keyboard focus
    if (el.matches('a')) {
      let hover
      const replay = () => {
        if (!introDone || reduceMotion) return
        hover?.progress(1).kill() // finish any run in progress so letters end clean
        hover = gsap.timeline()
        words.forEach((data, i) => hover.add(charSteps(gsap.timeline(), data), i * wordStagger))
      }
      el.addEventListener('mouseenter', replay)
      el.addEventListener('focus', replay)
    }
  })
}

/* ---------- About: ASCII sweep on scroll ----------
   Each block of copy stays hidden until it scrolls into view, then a band
   of glowing ascii characters sweeps over it and leaves the text behind.
   When the block scrolls out of view the band sweeps it away again. */
const sweepOptions = {
  duration: 3.75,
  angle: 100,
  band: 0.58,
  turbulence: 1.3,
  trail: 1.6,
  color: '#df00b3',
  charset: 'ascii',
  scale: 3.5,
  glow: 2,
  density: 0.9,
  softness: 0.45,
  tint: 0.75,
  aberration: 5,
  flicker: 0.35,
  spacing: 1,
  displace: 14,
  fade: 0.75,
  threshold: 0.1,
  contrast: 1.2,
  brightness: 0,
  invert: 0,
  // Not part of the stock component: our type is small and thin, so a cell
  // holds far less ink than the component expects and would only grow dots
  gain: 4,
}

function about() {
  // Fade the copy out just above the fixed footer text (see .about in style.css)
  const section = document.querySelector('.about')
  const footer = document.querySelector('.tagline')
  const setFade = () => {
    const y = footer.getBoundingClientRect().top - 12 - section.getBoundingClientRect().top
    section.style.setProperty('--fade-y', `${y}px`)
  }
  window.addEventListener('scroll', setFade, { passive: true })
  window.addEventListener('resize', setFade)
  setFade()

  if (reduceMotion) return

  // Ease the light leaks down behind the copy so it stays readable
  gsap.to('.backdrop__video', {
    opacity: 0.4,
    ease: 'none',
    scrollTrigger: { trigger: '.about', start: 'top bottom', end: 'top 40%', scrub: true },
  })

  document.fonts.ready.then(() => {
    document.querySelectorAll('.sweep').forEach((root) => {
      const sweep = createAsciiSweep(root, root.querySelector('.sweep__content'), sweepOptions)
      if (!sweep) return // no WebGL2: the text simply stays visible
      // Sweep in when the block enters the screen and out when it leaves,
      // in whichever direction the page is moving
      const up = sweepOptions.angle
      const down = sweepOptions.angle + 180
      ScrollTrigger.create({
        trigger: root,
        start: 'top 80%',
        end: 'bottom 30%',
        onEnter: () => sweep.show(up),
        onLeave: () => sweep.hide(up),
        onEnterBack: () => sweep.show(down),
        onLeaveBack: () => sweep.hide(down),
      })
    })
  })
}

/* ---------- Intro ---------- */
const targets = gsap.utils.toArray('.reveal')

// Text reveal + blinking terminal cursor, starting at `at` seconds
function textIntro(master, at) {
  reveal(targets, master, at)
  master.set('.cursor', { opacity: 1 })
  master.add(() => {
    introDone = true
    gsap.to('.cursor', { opacity: 0, duration: 1, ease: 'steps(1)', repeat: -1, yoyo: true })
  })
}

/* ---------- Pre-loader ----------
   A small dot bounces in place where the logo's center dot will be. Once the
   videos and font are ready it settles, and a circular mask expands from it
   to reveal the logo and the page. Plays on every load. */
// Center dot of the logo, in the SVG's 1200 x 1418 coordinate space
const LOGO_DOT = { x: 595, y: 603, d: 46, w: 1200, h: 1418 }

function whenReady() {
  const videoReady = (video) =>
    video.readyState >= 3
      ? Promise.resolve()
      : new Promise((resolve) => {
          video.addEventListener('canplay', resolve, { once: true })
          video.addEventListener('error', resolve, { once: true })
        })
  const img = document.querySelector('.logo__img')
  const assets = Promise.all([
    document.fonts.ready,
    img.decode().catch(() => {}),
    ...[...document.querySelectorAll('.backdrop__video')].map(videoReady),
  ])
  // Never hold the page hostage on a slow connection
  const timeout = new Promise((resolve) => setTimeout(resolve, 6000))
  return Promise.race([assets, timeout]).then(() => document.fonts.ready)
}

function preloader() {
  const root = document.querySelector('.preloader')
  const mask = root.querySelector('.preloader__mask')
  const dot = root.querySelector('.preloader__dot')
  const img = document.querySelector('.logo__img')
  const origin = { x: 0, y: 0 }

  // Line the pre-loader dot up with the dot inside the logo
  function place() {
    const rect = img.getBoundingClientRect()
    origin.x = rect.left + (LOGO_DOT.x / LOGO_DOT.w) * rect.width
    origin.y = rect.top + (LOGO_DOT.y / LOGO_DOT.h) * rect.height
    const d = (LOGO_DOT.d / LOGO_DOT.w) * rect.width
    gsap.set(dot, { left: origin.x, top: origin.y, width: d, height: d, margin: 0, xPercent: -50, yPercent: -50 })
    mask.style.setProperty('--x', `${origin.x}px`)
    mask.style.setProperty('--y', `${origin.y}px`)
  }
  history.scrollRestoration = 'manual'
  window.scrollTo(0, 0)
  place()
  window.addEventListener('resize', place)

  gsap.set('.logo', { opacity: 1 }) // hidden behind the mask until the reveal

  let ready = false
  let bounces = 0
  const minBounces = 3
  const height = 44

  const hop = (h) =>
    gsap
      .timeline()
      .to(dot, { y: -h, duration: 0.3 * Math.sqrt(h / height), ease: 'power2.out' })
      .to(dot, { y: 0, duration: 0.3 * Math.sqrt(h / height), ease: 'power2.in' })

  function loop() {
    if (ready && bounces >= minBounces) return settle()
    bounces++
    hop(height).eventCallback('onComplete', loop)
  }

  // Two decaying bounces, then rest
  function settle() {
    gsap
      .timeline({ onComplete: open })
      .add(hop(height * 0.45))
      .add(hop(height * 0.15))
      .to({}, { duration: 0.25 })
  }

  function open() {
    const { innerWidth: w, innerHeight: h } = window
    const radius = Math.hypot(Math.max(origin.x, w - origin.x), Math.max(origin.y, h - origin.y)) + 2
    const hole = { r: 0 }
    const master = gsap.timeline({
      onComplete: () => {
        window.removeEventListener('resize', place)
        root.remove()
        document.documentElement.classList.remove('preloading')
        ScrollTrigger.refresh() // scrolling was locked while triggers were measured
      },
    })
    master.to(hole, {
      r: radius,
      duration: 1.6,
      ease: 'power3.inOut',
      onUpdate: () => mask.style.setProperty('--r', `${hole.r}px`),
    })
    textIntro(master, 0.9)
  }

  gsap.from(dot, { scale: 0, duration: 0.2, ease: 'back.out(3)' })
  loop()
  whenReady().then(() => (ready = true))
}

/* ---------- Hero: the logo comes toward you on scroll ----------
   The hero is pinned while the logo travels toward the viewer in 3D,
   growing straight out from its center dot and turning transparent as it
   nears the camera. When it is gone the hero releases and the mission
   scrolls up. */
function hero() {
  if (reduceMotion) return

  const tl = gsap.timeline({
    scrollTrigger: {
      trigger: '.landing',
      start: 'top top',
      end: '+=130%',
      pin: true,
      scrub: 0.8, // eases toward the scroll position instead of snapping to it
      anticipatePin: 1,
    },
  })

  // The vanishing point is the center dot and perspective is 800px (see
  // .logo in style.css), so z: 760 is about 20x size, right at the camera
  tl.to('.logo__img', { z: 760, duration: 1, ease: 'power2.in' }, 0)
    .to('.logo__img', { autoAlpha: 0, duration: 1, ease: 'power1.in' }, 0)
}

// Reduced motion: no pre-loader and no animation, just show everything
function still() {
  gsap.set(targets, { visibility: 'visible' })
  gsap.set(['.logo', '.cursor'], { opacity: 1 })
}

hero()
about()

if (document.documentElement.classList.contains('no-preloader')) {
  document.fonts.ready.then(still)
} else {
  preloader()
}
