import gsap from 'gsap'
import { SplitText } from 'gsap/SplitText'
import '@fontsource/ibm-plex-mono/400.css'
import './style.css'

import logoUrl from './assets/temple-logo.svg'
import leaks01 from './assets/light-leaks-01.mp4'
import leaks02 from './assets/light-leaks-02.mp4'

gsap.registerPlugin(SplitText)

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

function intro() {
  const targets = gsap.utils.toArray('.reveal')

  if (reduceMotion) {
    gsap.set(targets, { visibility: 'visible' })
    gsap.set(['.logo', '.cursor'], { opacity: 1 })
    return
  }

  const master = gsap.timeline({ delay: 0.3 })

  // Logo flickers on in hard steps, like the text
  master.to('.logo', { opacity: 1, duration: 0.5, ease: 'steps(4)' }, 0)

  reveal(targets, master, 0.6)

  // Terminal cursor: appears after the last word, then blinks
  master.set('.cursor', { opacity: 1 })
  master.add(() => {
    gsap.to('.cursor', { opacity: 0, duration: 1, ease: 'steps(1)', repeat: -1, yoyo: true })
  })
}

document.fonts.ready.then(intro)
