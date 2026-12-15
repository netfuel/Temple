import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { ScrollToPlugin } from 'gsap/ScrollToPlugin'
import '@fontsource/ibm-plex-mono/400.css'
import './style.css'

import logoUrl from './assets/temple-logo.svg'
import leaks01 from './assets/light-leaks-01.mp4'
import leaks02 from './assets/light-leaks-02.mp4'

gsap.registerPlugin(SplitText, ScrollTrigger, ScrollToPlugin)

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
function charSteps(tl, { chars, first, second }) {
  chars.forEach((char, j) => {
    const start = j * letterStagger
    tl.set(char, { opacity: 1, color: first, backgroundColor: first }, start)
    tl.set(char, { backgroundColor: second }, start + stepDuration)
    // Clearing the inline colors leaves the letter in whatever color the page gives it
    tl.set(char, { clearProps: 'color,backgroundColor' }, start + stepDuration * 2)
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
    const words = []

    split.words.forEach((word) => {
      // Read the color pair from CSS, then take the class off again so the
      // word itself keeps the normal text color
      const colorClass = colorClasses[wordIndex % colorClasses.length]
      word.classList.add(colorClass)
      const style = getComputedStyle(word)
      const first = style.color
      const second = style.backgroundColor
      word.classList.remove(colorClass)

      const chars = split.chars.filter((char) => word.contains(char))
      const data = { chars, first, second }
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

/* ---------- Intro ---------- */
const targets = gsap.utils.toArray('.reveal')
const scrollTargets = gsap.utils.toArray('.reveal-scroll')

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
        window.scrollTo(0, 0) // every load starts at the hero (see the script in index.html)
        ScrollTrigger.refresh() // scrolling was locked while triggers were measured
        scrollHint()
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

/* ---------- Stage: logo flies past, then the mission types out ----------
   The stage is pinned for the whole sequence and driven by scroll:
   1. The logo travels toward the viewer in 3D, growing straight out from its
      center dot and turning transparent as it nears the camera.
   2. A terminal cursor appears in the middle of the screen, where the logo
      was, and the mission types out from it character by character. */
function stage() {
  if (reduceMotion) return
  document.documentElement.classList.add('is-terminal')

  const mission = document.querySelector('.mission')
  const text = mission.querySelector('.mission__text')
  const cursor = mission.querySelector('.mission__cursor')
  const footer = document.querySelector('.tagline')

  const split = SplitText.create(text.querySelectorAll('h2, p'), { type: 'words, chars', charsClass: 'type-char' })
  const chars = split.chars
  gsap.set(chars, { visibility: 'hidden' })

  // Each word gets one of the color pairs from style.css (.color-1 ...), the
  // same ones the nav and footer use
  const pairs = colorClasses.map((name) => {
    const probe = document.body.appendChild(Object.assign(document.createElement('span'), { className: name }))
    const { color, backgroundColor } = getComputedStyle(probe)
    probe.remove()
    return { first: color, second: backgroundColor }
  })
  const pairOf = new Map()
  split.words.forEach((word, i) => {
    word.querySelectorAll('.type-char').forEach((char) => pairOf.set(char, pairs[i % pairs.length]))
  })
  const running = new Map()

  // A letter lands as a solid block, the block changes color, then it
  // clears to leave the letter in the text color
  function showChar(char, delay) {
    const { first, second } = pairOf.get(char)
    running.get(char)?.kill()
    running.set(
      char,
      gsap
        .timeline({ delay })
        .set(char, { visibility: 'visible', color: first, backgroundColor: first })
        .set(char, { backgroundColor: second }, stepDuration)
        .set(char, { clearProps: 'color,backgroundColor' }, stepDuration * 2),
    )
  }

  function hideChar(char) {
    running.get(char)?.kill()
    gsap.set(char, { visibility: 'hidden', clearProps: 'color,backgroundColor' })
  }

  const typed = { count: 0 }
  let shown = 0
  const moveText = gsap.quickTo(text, 'y', { duration: 0.25, ease: 'power2.out' })

  // Put the cursor after the last typed character and keep the typed part
  // of the text centered on the middle of the screen. Once it is taller
  // than the space available, older lines scroll off the top instead.
  function layout(immediate) {
    const box = text.getBoundingClientRect()
    const target = chars[Math.min(shown, chars.length - 1)].getBoundingClientRect()
    const atEnd = shown >= chars.length
    const left = target.left - box.left + (atEnd ? target.width : 0)
    const top = target.top - box.top
    gsap.set(cursor, { x: left, y: top })

    // Bounds come from the mission's own box. On phones the pinned stage keeps
    // the height it had when the browser toolbar was showing, so it can be
    // shorter than the window.
    const styles = getComputedStyle(mission)
    const height = mission.offsetHeight
    const topBound = parseFloat(styles.getPropertyValue('--top'))
    const bottomBound = height - parseFloat(styles.getPropertyValue('--bottom'))
    const typedHeight = top + target.height
    const centered = height / 2 - typedHeight / 2
    const y = typedHeight > bottomBound - topBound ? bottomBound - typedHeight : Math.max(centered, topBound)
    if (immediate) gsap.set(text, { y })
    else moveText(y)
  }

  function type() {
    const count = Math.round(typed.count)
    if (count === shown) return
    // Letters that arrive together (a fast scroll) still land one after another
    for (let i = shown; i < count; i++) showChar(chars[i], Math.min((i - shown) * 0.012, 0.4))
    for (let i = count; i < shown; i++) hideChar(chars[i])
    shown = count
    layout()
  }

  function measure() {
    // Keep the copy clear of the fixed footer text
    const overlap = Math.max(0, mission.getBoundingClientRect().bottom - footer.getBoundingClientRect().top)
    mission.style.setProperty('--bottom', `${overlap + 16}px`)
    layout(true)
  }
  measure()
  ScrollTrigger.addEventListener('refresh', measure)
  // Phone toolbars resize the window without a ScrollTrigger refresh
  window.addEventListener('resize', measure)
  window.visualViewport?.addEventListener('resize', measure)

  // One unit of timeline = one screen height of scrolling
  const tl = gsap.timeline({
    scrollTrigger: {
      id: 'stage',
      trigger: '.stage',
      start: 'top top',
      end: '+=480%',
      pin: true,
      scrub: 0.8, // eases toward the scroll position instead of snapping to it
      anticipatePin: 1,
    },
    onUpdate: swapCursor,
  })

  // The cursor jumps from the footer to the middle of the screen once the
  // logo has gone. Set directly from the timeline position, so it can never
  // be left showing in the wrong place.
  const footerCursor = document.querySelector('.tagline .cursor')
  let typing
  function swapCursor() {
    const now = tl.time() >= 1.35
    if (now === typing) return
    typing = now
    cursor.style.visibility = now ? 'visible' : 'hidden'
    footerCursor.style.visibility = now ? 'hidden' : ''
  }
  swapCursor()

  // 1. The vanishing point is the center dot and perspective is 800px (see
  //    .logo in style.css), so z: 760 is about 20x size, right at the camera
  tl.to('.logo__img', { z: 760, duration: 1.3, ease: 'power2.in' }, 0)
    .to('.logo__img', { autoAlpha: 0, duration: 1.3, ease: 'power1.in' }, 0)
    // 2. The mission types out from the middle of the screen
    .to('.backdrop__video', { opacity: 0.4, duration: 0.5, ease: 'none' }, 1)
    .to(typed, { count: chars.length, duration: 3.2, ease: 'none', onUpdate: type }, 1.5)
    .to({}, { duration: 0.1 }) // a beat at the end before the page stops
}

/* ---------- Gallery ----------
   Comes after the stage in the scroll. Each item tilts from a random angle
   to its opposite and its image drifts (parallax) as it crosses the screen;
   on desktop the whole grid also leans slightly toward the mouse. */
const globUrls = (modules) =>
  Object.entries(modules)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, url]) => url)
const galleryThumbs = globUrls(
  import.meta.glob('./assets/gallery/*.webp', { eager: true, query: '?url', import: 'default' }),
)
const galleryFull = globUrls(
  import.meta.glob('./assets/gallery/full/*.webp', { eager: true, query: '?url', import: 'default' }),
)
const galleryAlts = [
  'Purple and red lasers over a dance floor',
  'A crowd waving pink balloons',
  'A disco ball hanging in a tree',
  'Purple lasers under a neon Sauna sign',
  'A crowd with hands up, seen from behind the DJ booth',
  'A daytime party under rainbow balloons and a disco ball',
  'A crowd silhouetted in fog, in black and white',
  'A red heart-shaped Sauna sign',
  'People dancing under bright blue lights',
  'A crowd dancing outdoors at Sauna Pride',
  'A DJ at the decks in blue light',
  'Hands raised under blue stage lights',
  'A disco ball and bunting above a dark dance floor',
  'A red room with a Sauna projection and a disco ball',
  'Dancers in green fog under a disco ball',
  'A DJ playing outdoors in the daytime',
  'A stage draped in orange streamers',
  'A cheering crowd seen from the DJ booth',
  'A crowd facing pink stage lights',
  'A long line outside Nocturnal at night, in black and white',
]

// Enlarged view: three slides (previous, current, next) sit side by side and
// follow the finger; letting go past the threshold slides to the neighbour.
function lightbox() {
  const total = galleryFull.length
  const pad = (n) => String(n).padStart(2, '0')
  const el = document.createElement('div')
  el.className = 'lightbox'
  el.hidden = true
  el.setAttribute('role', 'dialog')
  el.setAttribute('aria-modal', 'true')
  el.setAttribute('aria-label', 'Photo gallery')
  el.innerHTML = `
    <div class="lightbox__track">
      ${'<div class="lightbox__slide"><img alt="" draggable="false" /></div>'.repeat(3)}
    </div>
    <p class="lightbox__count" aria-live="polite"></p>
    <button class="lightbox__close" type="button">close</button>
    <button class="lightbox__arrow lightbox__arrow--prev" type="button" aria-label="Previous photo">&lt;</button>
    <button class="lightbox__arrow lightbox__arrow--next" type="button" aria-label="Next photo">&gt;</button>`
  document.body.append(el)

  const track = el.querySelector('.lightbox__track')
  const count = el.querySelector('.lightbox__count')
  const closeButton = el.querySelector('.lightbox__close')
  let slides = gsap.utils.toArray('.lightbox__slide', el) // [previous, current, next]
  let index = 0
  let busy = false
  let opener = null
  const speed = reduceMotion ? 0 : 1

  const wrap = (i) => (i + total) % total
  const fill = (slide, i) => {
    const img = slide.querySelector('img')
    const url = galleryFull[wrap(i)]
    if (img.getAttribute('src') !== url) img.src = url
    img.alt = galleryAlts[wrap(i)] || ''
  }
  const layout = () => {
    slides.forEach((slide, role) => {
      fill(slide, index + role - 1)
      gsap.set(slide, { xPercent: (role - 1) * 100 })
      slide.setAttribute('aria-hidden', role === 1 ? 'false' : 'true')
    })
    gsap.set(track, { x: 0 })
    count.textContent = `${pad(index + 1)} / ${pad(total)}`
  }

  const go = (dir) => {
    if (busy || el.hidden) return
    busy = true
    gsap.to(track, {
      x: -dir * window.innerWidth,
      duration: 0.4 * speed,
      ease: 'power3.out',
      onComplete: () => {
        index = wrap(index + dir)
        // Recycle the slide that went off the far side
        if (dir > 0) slides.push(slides.shift())
        else slides.unshift(slides.pop())
        layout()
        busy = false
      },
    })
  }

  const open = (i, from) => {
    index = i
    opener = from
    slides.forEach((slide) => slide.querySelector('img').removeAttribute('src'))
    layout()
    el.hidden = false
    document.documentElement.classList.add('lightbox-open')
    gsap.killTweensOf(el)
    gsap.fromTo(el, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 * speed, ease: 'power2.out' })
    gsap.fromTo(slides[1], { scale: 0.94 }, { scale: 1, duration: 0.5 * speed, ease: 'power3.out' })
    closeButton.focus({ preventScroll: true })
  }
  const close = () => {
    if (el.hidden) return
    document.documentElement.classList.remove('lightbox-open')
    gsap.to(el, {
      autoAlpha: 0,
      duration: 0.25 * speed,
      ease: 'power2.in',
      onComplete: () => {
        el.hidden = true
        busy = false
      },
    })
    opener?.focus({ preventScroll: true })
  }

  closeButton.addEventListener('click', close)
  el.querySelector('.lightbox__arrow--prev').addEventListener('click', () => go(-1))
  el.querySelector('.lightbox__arrow--next').addEventListener('click', () => go(1))

  // Swipe (touch) or drag (mouse)
  let drag = null
  track.addEventListener('pointerdown', (e) => {
    if (busy || (e.pointerType === 'mouse' && e.button !== 0)) return
    drag = { id: e.pointerId, x: e.clientX, dx: 0, t: performance.now(), onImage: e.target.tagName === 'IMG' }
    track.setPointerCapture(e.pointerId)
  })
  track.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return
    drag.dx = e.clientX - drag.x
    gsap.set(track, { x: drag.dx })
  })
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    const { dx, t, onImage } = drag
    drag = null
    const fast = Math.abs(dx) / (performance.now() - t) > 0.5 && Math.abs(dx) > 24
    if (Math.abs(dx) > Math.min(110, window.innerWidth * 0.18) || fast) go(dx < 0 ? 1 : -1)
    else {
      gsap.to(track, { x: 0, duration: 0.3 * speed, ease: 'power3.out' })
      // A plain tap beside the photo closes the view
      if (e.type === 'pointerup' && Math.abs(dx) < 6 && !onImage) close()
    }
  }
  track.addEventListener('pointerup', release)
  track.addEventListener('pointercancel', release)

  // The page behind stays where it is
  el.addEventListener('wheel', (e) => e.preventDefault(), { passive: false })
  el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false })
  window.addEventListener('keydown', (e) => {
    if (el.hidden) return
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowRight') go(1)
    else if (e.key === 'ArrowLeft') go(-1)
    else if (e.key === 'Tab') {
      // Keep focus on the viewer's own buttons
      const buttons = [...el.querySelectorAll('button')].filter((b) => b.offsetParent)
      const at = buttons.indexOf(document.activeElement)
      e.preventDefault()
      buttons[(at + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus()
    } else if ([' ', 'PageUp', 'PageDown', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
      if (e.key !== ' ' || document.activeElement.tagName !== 'BUTTON') e.preventDefault()
    }
  })

  return open
}

function gallery() {
  const root = document.querySelector('.gallery')
  const total = galleryThumbs.length
  root.innerHTML = galleryThumbs
    .map(
      (url, i) =>
        `<div class="gallery__item"><button class="gallery__media" type="button" data-index="${i}" aria-label="Enlarge photo ${i + 1} of ${total}: ${galleryAlts[i] || ''}"><img src="${url}" alt="" /></button></div>`,
    )
    .join('')

  const open = lightbox()
  root.addEventListener('click', (e) => {
    const button = e.target.closest('.gallery__media')
    if (button) open(Number(button.dataset.index), button)
  })
  if (reduceMotion) return

  // The images define the height of the section, wait for them
  const images = gsap.utils.toArray('img', root)
  gsap.set(images, { opacity: 0 }) // each one appears with the color blocks below
  Promise.all(images.map((img) => img.decode().catch(() => {}))).then(() => {
    const items = gsap.utils.toArray('.gallery__item', root)
    const depths = [-5, 7, 18] // vw away from / toward the viewer; perspective is 70vw (110vw on phones)

    // Images are scaled up so the parallax never reveals an empty edge
    gsap.set(images, { scale: 1.2 })

    const timelines = items.map((item, i) => {
      const angle = gsap.utils.random(-5, 5)
      const depth = depths[i % depths.length]
      // A fixed sideways turn, plus a tilt that swings as the item crosses the screen
      const tilt = gsap.utils.random(7, 11)
      gsap.set(item, { z: depth + 'vw', zIndex: depths.indexOf(depth) + 1, rotationY: gsap.utils.random(-9, 9) })

      return gsap
        .timeline({ paused: true, defaults: { ease: 'none' } })
        .fromTo(item, { rotation: angle, rotationX: -tilt }, { rotation: -angle, rotationX: tilt }, 0)
        .fromTo(item.querySelector('img'), { yPercent: -10 }, { yPercent: 10 }, 0)
    })

    // Progress 0 when an item enters the screen, 0.5 when centered, 1 when it leaves
    const update = () => {
      const progresses = items.map((item) => {
        const rect = item.getBoundingClientRect()
        const half = item.offsetHeight / 2
        return gsap.utils.mapRange(window.innerHeight + half, -half, 0, 1, rect.top + rect.height / 2)
      })
      timelines.forEach((tl, i) => tl.progress(progresses[i]))
    }

    // The vanishing point travels down the grid while scrolling
    gsap.fromTo(
      root,
      { perspectiveOrigin: '50% 10%' },
      {
        perspectiveOrigin: '50% 90%',
        ease: 'none',
        scrollTrigger: { trigger: root, start: 'top bottom', end: 'bottom bottom', scrub: true, onRefresh: update },
        onUpdate: update,
      },
    )

    // Each image arrives like the text: vertical strips flash a solid color,
    // switch to a second color, then clear to show the photo underneath.
    const strips = 4
    const stripStagger = 0.05 // short enough that all strips are lit before the first clears
    const probe = document.createElement('span')
    root.append(probe)
    const pairs = colorClasses.map((name) => {
      probe.className = name
      const style = getComputedStyle(probe)
      return [style.color, style.backgroundColor]
    })
    probe.remove()

    const appear = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          appear.unobserve(entry.target)
          const media = entry.target
          const [first, second] = pairs[Number(media.dataset.index) % pairs.length]
          const blocks = document.createElement('span')
          blocks.className = 'gallery__blocks'
          blocks.innerHTML = '<span></span>'.repeat(strips)
          media.append(blocks)

          const tl = gsap.timeline({ onComplete: () => blocks.remove() })
          ;[...blocks.children].forEach((strip, j) => {
            const start = j * stripStagger
            gsap.set(strip, { left: (j * 100) / strips + '%', opacity: 0 })
            tl.set(strip, { opacity: 1, backgroundColor: first }, start)
            tl.set(strip, { backgroundColor: second }, start + stepDuration)
            tl.set(strip, { opacity: 0 }, start + stepDuration * 2)
          })
          // The photo switches on once every strip is covering it
          tl.set(media.querySelector('img'), { opacity: 1 }, (strips - 1) * stripStagger + 0.01)
        })
      },
      { threshold: 0.3 },
    )
    gsap.utils.toArray('.gallery__media', root).forEach((media) => appear.observe(media))

    // Slight mouse drift; deeper items shift more under perspective
    const xTo = gsap.quickTo(items, 'x', { duration: 0.8, ease: 'power3' })
    const yTo = gsap.quickTo(items, 'y', { duration: 0.8, ease: 'power3' })
    gsap.matchMedia().add('(min-width: 767px)', () => {
      const onMove = (e) => {
        xTo((e.clientX / window.innerWidth * 2 - 1) * 30)
        yTo((e.clientY / window.innerHeight * 2 - 1) * 30)
      }
      const onLeave = () => {
        xTo(0)
        yTo(0)
      }
      window.addEventListener('mousemove', onMove)
      document.documentElement.addEventListener('mouseleave', onLeave)
      return () => {
        window.removeEventListener('mousemove', onMove)
        document.documentElement.removeEventListener('mouseleave', onLeave)
        onLeave()
      }
    })

    ScrollTrigger.refresh()
  })
}

/* ---------- Scroll hint ----------
   A small arrow on the hero. It appears 3 seconds after the page is revealed
   and shows whenever the visitor is at the top of the page. Pressing it
   scrolls smoothly through the logo fly-through to the fully typed mission. */
function scrollHint() {
  const hint = document.querySelector('.scroll-hint')
  // "At the top" is generous: the first part of the scroll barely moves the logo
  const update = () => {
    const visible = window.scrollY < window.innerHeight * 0.3
    hint.classList.toggle('is-visible', visible)
    hint.tabIndex = visible ? 0 : -1
  }
  setTimeout(() => {
    update()
    window.addEventListener('scroll', update, { passive: true })
  }, 3000)

  hint.addEventListener('click', () => {
    const stageTrigger = ScrollTrigger.getById('stage')
    if (!stageTrigger) {
      // Reduced motion: the mission is a plain section below the hero
      document.querySelector('#about').scrollIntoView()
      return
    }
    // The mission finishes typing at 4.7 of the stage's 4.8 timeline units.
    // Any scroll, swipe or key press from the visitor takes over.
    const y = stageTrigger.start + (stageTrigger.end - stageTrigger.start) * (4.7 / 4.8)
    gsap.to(window, { scrollTo: { y, autoKill: true }, duration: 5, ease: 'power1.inOut', overwrite: true })
  })
}

/* ---------- Contact ----------
   The footer form. Its text gets the multicolor reveal when it scrolls into
   view. Three light checks keep bots out: a sum to answer, a hidden field
   people never see, and a minimum time before the form can be sent. */
const contactEndpoint = import.meta.env.VITE_CONTACT_ENDPOINT

function contact() {
  const root = document.querySelector('.contact')
  const form = root.querySelector('.contact__form')
  const status = root.querySelector('.contact__status')
  const send = root.querySelector('.contact__send')
  const sum = root.querySelector('.contact__sum')
  let answer
  let shownAt = 0

  const challenge = () => {
    const a = gsap.utils.random(2, 9, 1)
    const b = gsap.utils.random(1, 9, 1)
    answer = a + b
    sum.textContent = `${a} + ${b} =`
    form.elements.check.value = ''
  }
  challenge()

  if (!reduceMotion) {
    const fields = gsap.utils.toArray('input, textarea, .contact__sum', form).filter((el) => !el.closest('.contact__trap'))
    const master = gsap.timeline({ paused: true })
    reveal(gsap.utils.toArray('.reveal-scroll', root), master, 0)
    gsap.set(fields, { opacity: 0 })
    master.set(fields, { opacity: 1, stagger: wordStagger }, 0.3)
    ScrollTrigger.create({
      trigger: root.querySelector('.contact__inner'),
      start: 'top 75%',
      once: true,
      onEnter: () => {
        shownAt = performance.now()
        master.play()
      },
    })
  }

  const say = (text) => {
    status.textContent = text ? `> ${text}` : ''
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(form))

    if (Number(data.check.trim()) !== answer) {
      challenge()
      say('wrong answer, try the new sum')
      form.elements.check.focus()
      return
    }
    // Bots: pretend it worked so they have nothing to learn from
    if (data._honey || performance.now() - shownAt < 3000) {
      form.reset()
      challenge()
      say('message sent. thank you.')
      return
    }
    if (!contactEndpoint) {
      say('sending is not set up yet')
      return
    }

    send.disabled = true
    say('sending...')
    try {
      const response = await fetch(contactEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          message: data.message,
          _subject: 'Temple website message',
          _template: 'table',
          _captcha: 'false',
        }),
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok || String(result.success) === 'false') throw new Error(result.message || response.status)
      form.reset()
      say('message sent. thank you.')
    } catch {
      say('could not send. please try again.')
    }
    challenge()
    send.disabled = false
  })
}

// Reduced motion: no pre-loader and no animation, just show everything
function still() {
  gsap.set([...targets, ...scrollTargets], { visibility: 'visible' })
  gsap.set(['.logo', '.cursor'], { opacity: 1 })
  scrollHint()
}

/* ---------- Start ----------
   Everything above measures the page and reads colors from the stylesheet, so
   wait until it has been applied. Some phone browsers run this script first. */
function start() {
  stage()
  gallery()
  contact()

  if (document.documentElement.classList.contains('no-preloader')) {
    document.fonts.ready.then(still)
  } else {
    preloader()
  }
}

const stylesApplied = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() !== ''
;(function whenStyled() {
  if (stylesApplied()) start()
  else requestAnimationFrame(whenStyled)
})()
