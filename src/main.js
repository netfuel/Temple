import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import '@fontsource/ibm-plex-mono/400.css'
import './style.css'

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

function reveal(elements, master, at) {
  let wordIndex = 0

  elements.forEach((el) => {
    const split = SplitText.create(el, {
      type: 'words, chars',
      wordsClass: 'word',
      charsClass: 'char',
    })
    const finalColor = getComputedStyle(el).color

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
      gsap.set(chars, { opacity: 0, color: first, backgroundColor: first })
      gsap.set(word, { yPercent: -20 })

      const tl = gsap.timeline()
      tl.set(word, { yPercent: -9 }, 0.1)
        .set(word, { yPercent: -2 }, 0.2)
        .set(word, { yPercent: 0 }, 0.3)

      chars.forEach((char, j) => {
        const start = j * letterStagger
        tl.set(char, { opacity: 1 }, start)
        tl.set(char, { backgroundColor: second }, start + stepDuration)
        tl.set(char, { backgroundColor: hidden, color: finalColor }, start + stepDuration * 2)
      })

      master.add(tl, at + wordIndex * wordStagger)
      wordIndex++
    })

    gsap.set(el, { visibility: 'visible' })
  })
}

/* ---------- About: lines assemble on scroll ----------
   Every line starts with its words justified across the full column width.
   As the line scrolls up from the bottom of the screen the words slide
   together into their normal positions. */
function about() {
  ScrollTrigger.create({
    trigger: '.about',
    start: 'top 80px',
    toggleClass: { targets: '.nav', className: 'is-stuck' },
  })

  if (reduceMotion) return
  const content = document.querySelector('.about__content')

  // Ease the light leaks down behind the copy so it stays readable
  gsap.to('.backdrop__video', {
    opacity: 0.4,
    ease: 'none',
    scrollTrigger: { trigger: '.about', start: 'top bottom', end: 'top 40%', scrub: true },
  })

  content.querySelectorAll('p').forEach((paragraph) => {
    let tweens = []

    SplitText.create(paragraph, {
      type: 'lines, words',
      linesClass: 'line',
      wordsClass: 'line-word',
      autoSplit: true, // re-split when the column width or font changes
      onSplit(self) {
        tweens.forEach((tween) => {
          tween.scrollTrigger?.kill()
          tween.kill()
        })
        tweens = []

        const box = paragraph.getBoundingClientRect()

        self.lines.forEach((line) => {
          const words = self.words.filter((word) => line.contains(word))
          const rects = words.map((word) => word.getBoundingClientRect())
          const wordsWidth = rects.reduce((sum, rect) => sum + rect.width, 0)
          const gap = words.length > 1 ? Math.max(box.width - wordsWidth, 0) / (words.length - 1) : 0

          let targetLeft = 0
          words.forEach((word, i) => {
            gsap.set(word, { x: targetLeft - (rects[i].left - box.left) })
            targetLeft += rects[i].width + gap
          })

          tweens.push(
            gsap.to(words, {
              x: 0,
              ease: 'power2.out',
              scrollTrigger: { trigger: line, start: 'top bottom', end: 'top 60%', scrub: 0.2 },
            }),
          )
        })
      },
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
    gsap.to('.cursor', { opacity: 0, duration: 1, ease: 'steps(1)', repeat: -1, yoyo: true })
  })
}

/* ---------- Pre-loader ----------
   A small dot bounces in place where the logo's center dot will be. Once the
   videos and font are ready it settles, and a circular mask expands from it
   to reveal the logo and the page. Plays once per session. */
const SESSION_KEY = 'temple:loaded'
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
      },
    })
    master.to(hole, {
      r: radius,
      duration: 1.6,
      ease: 'power3.inOut',
      onUpdate: () => mask.style.setProperty('--r', `${hole.r}px`),
    })
    textIntro(master, 0.9)
    try {
      sessionStorage.setItem(SESSION_KEY, '1')
    } catch (e) {}
  }

  gsap.from(dot, { scale: 0, duration: 0.2, ease: 'back.out(3)' })
  loop()
  whenReady().then(() => (ready = true))
}

function intro() {
  if (reduceMotion) {
    gsap.set(targets, { visibility: 'visible' })
    gsap.set(['.logo', '.cursor'], { opacity: 1 })
    return
  }

  // Later loads in the same session: logo flickers on in hard steps, like the text
  const master = gsap.timeline({ delay: 0.3 })
  master.to('.logo', { opacity: 1, duration: 0.5, ease: 'steps(4)' }, 0)
  textIntro(master, 0.6)
}

about()

if (document.documentElement.classList.contains('no-preloader')) {
  document.fonts.ready.then(intro)
} else {
  preloader()
}
