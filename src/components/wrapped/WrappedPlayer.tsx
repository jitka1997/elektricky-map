'use client'

import { useEffect, useMemo, useRef, useState } from 'react'

import type { WrappedStory } from '@/lib/wrapped'
import { createWrappedMusic } from '@/lib/wrappedMusic'

// The slides are drawn at this size and scaled to the screen.
const WIDTH = 390
const HEIGHT = 844
// Holding a slide this long pauses it; shorter is a tap.
const HOLD_MS = 220
// Remembers on this device that you turned the music off.
const MUTED_KEY = 'wrapped-muted'

/**
 * Plays one person's Wrapped like a story: a slide moves on by itself when
 * the bar at its top has filled, a tap on the right skips ahead and on the
 * left goes back, and holding the slide or the pause button stops it. Music
 * starts with your first tap and stops and starts with the slides.
 *
 * The slides are ready markup, so this works on them directly: one slide is
 * shown at a time, and the class wr-play starts its animations and its timer.
 */
const WrappedPlayer = ({
  story,
  onClose,
}: {
  story: WrappedStory
  onClose: () => void
}) => {
  const stage = useRef<HTMLDivElement>(null)
  const safe = useRef<HTMLDivElement>(null)
  const fit = useRef<HTMLDivElement>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [where, setWhere] = useState('')
  const html = useMemo(() => story.slides.join('\n'), [story.slides])
  // The latest onClose, without restarting the story when the parent renders.
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])

  useEffect(() => {
    const stageEl = stage.current
    const safeEl = safe.current
    const fitEl = fit.current
    if (!stageEl || !safeEl || !fitEl) return
    const slides = [
      ...fitEl.querySelectorAll<HTMLElement>(':scope > .wr-slide'),
    ]
    let current = 0
    let held = false
    let paused = false
    let swallow = false
    let holdTimer: ReturnType<typeof setTimeout> | undefined
    let noticeTimer: ReturnType<typeof setTimeout> | undefined

    // The music: on unless you turned it off before. It can only start from
    // a tap or a key (browsers keep a page quiet until then).
    const music = createWrappedMusic()
    let muted = false
    try {
      muted = localStorage.getItem(MUTED_KEY) === '1'
    } catch {}
    const sound = () => {
      music.setMuted(muted)
      stageEl.classList.toggle('wr-muted', muted)
      for (const button of fitEl.querySelectorAll('[data-wr="music"]'))
        button.setAttribute('aria-label', muted ? 'Music on' : 'Music off')
    }

    const resize = () => {
      const scale = Math.min(
        safeEl.clientWidth / WIDTH,
        safeEl.clientHeight / HEIGHT,
        1.3
      )
      fitEl.style.transform = `scale(${scale})`
    }

    const say = (text: string) => {
      setNotice(text)
      clearTimeout(noticeTimer)
      noticeTimer = setTimeout(() => setNotice(null), 2600)
    }

    // Three things stop a slide: the pause button, a finger holding it, and
    // leaving the page.
    const still = () => {
      stageEl.classList.toggle('wr-held', paused || held || document.hidden)
      stageEl.classList.toggle('wr-paused', paused)
      for (const button of fitEl.querySelectorAll('[data-wr="pause"]'))
        button.setAttribute('aria-label', paused ? 'Play' : 'Pause')
      if (paused || held || document.hidden) music.rest()
      else music.wake()
    }

    // Shows one slide and starts its animation from the beginning.
    const show = (index: number, auto = false) => {
      if (index < 0) return
      if (index >= slides.length) {
        if (!auto) say('That was the last slide.')
        return
      }
      paused = false
      still()
      slides.forEach((slide, k) => {
        slide.hidden = k !== index
        slide.classList.remove('wr-play')
      })
      // Reading a size makes the browser restart the animations.
      void slides[index].offsetWidth
      slides[index].classList.add('wr-play')
      current = index
      clearTimeout(noticeTimer)
      setNotice(null)
      setWhere(`Slide ${index + 1} of ${slides.length}`)
    }

    // The last slide as a picture: the share sheet where there is one, else
    // a download. The file is made ahead, so the share sheet opens straight
    // from the tap (browsers refuse it after a wait).
    const pictureName = `elektricky-wrapped-${story.year}.png`
    let picture: File | null = null
    if (story.card)
      void fetch(story.card)
        .then((response) => response.blob())
        .then((blob) => {
          picture = new File([blob], pictureName, { type: 'image/png' })
        })
        .catch(() => {})
    const share = () => {
      if (!picture) return say('The picture is not ready yet.')
      paused = true
      still()
      const file = picture
      if (navigator.canShare?.({ files: [file] })) {
        navigator.share({ files: [file] }).catch((error) => {
          // Closing the share sheet is not a failure.
          if ((error as { name?: string }).name !== 'AbortError')
            say("Couldn't share the picture. Try again.")
        })
        return
      }
      const url = URL.createObjectURL(file)
      const link = document.createElement('a')
      link.href = url
      link.download = pictureName
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      say('Saved the picture to your downloads.')
    }

    // The timer: a slide's bar has filled up.
    const onAnimationEnd = (event: AnimationEvent) => {
      if (event.animationName === 'wr-fill') show(current + 1, true)
    }
    // Holding pauses; letting go carries on and does not count as a tap.
    const onDown = (event: PointerEvent) => {
      if ((event.target as Element).closest('button')) return
      clearTimeout(holdTimer)
      holdTimer = setTimeout(() => {
        held = true
        still()
      }, HOLD_MS)
    }
    const onUp = () => {
      clearTimeout(holdTimer)
      if (!held) return
      held = false
      still()
      swallow = true
      setTimeout(() => {
        swallow = false
      }, 350)
    }
    const onClick = (event: MouseEvent) => {
      if (swallow) {
        swallow = false
        return
      }
      const button = (event.target as Element).closest<HTMLElement>('button')
      if (button) {
        const what = button.dataset.wr
        if (what === 'close') return close.current()
        music.start()
        if (what === 'pause') {
          paused = !paused
          still()
        } else if (what === 'music') {
          muted = !muted
          try {
            localStorage.setItem(MUTED_KEY, muted ? '1' : '0')
          } catch {}
          sound()
        } else if (what === 'share') share()
        return
      }
      music.start()
      const box = fitEl.getBoundingClientRect()
      const back = event.clientX - box.left < box.width / 3
      show(current + (back ? -1 : 1))
    }
    const onKey = (event: KeyboardEvent) => {
      const onButton = (event.target as Element | null)?.closest?.('button')
      if (event.key === 'ArrowRight' || (event.key === ' ' && !onButton)) {
        event.preventDefault()
        music.start()
        show(current + 1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        show(current - 1)
      } else if (event.key === 'Escape') close.current()
    }
    const noMenu = (event: Event) => event.preventDefault()

    fitEl.addEventListener('animationend', onAnimationEnd)
    fitEl.addEventListener('pointerdown', onDown)
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'] as const)
      fitEl.addEventListener(type, onUp)
    fitEl.addEventListener('contextmenu', noMenu)
    fitEl.addEventListener('click', onClick)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', still)
    // The page behind must not scroll under the story.
    const scroll = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'

    resize()
    // On the cover, a word about the music, which starts with the next slide:
    // a phone on silent plays none, and the page can't tell. Gone once the
    // music is switched off here.
    const tip = document.createElement('p')
    tip.className = 'wr-tip wr-rise'
    tip.textContent =
      "If you don't hear anything on the next slide, take your phone off silent."
    slides[0]?.append(tip)

    sound()
    show(0)
    fitEl.focus({ preventScroll: true })

    return () => {
      clearTimeout(holdTimer)
      clearTimeout(noticeTimer)
      fitEl.removeEventListener('animationend', onAnimationEnd)
      fitEl.removeEventListener('pointerdown', onDown)
      for (const type of [
        'pointerup',
        'pointercancel',
        'pointerleave',
      ] as const)
        fitEl.removeEventListener(type, onUp)
      fitEl.removeEventListener('contextmenu', noMenu)
      fitEl.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', still)
      document.documentElement.style.overflow = scroll
      stageEl.classList.remove('wr-held', 'wr-paused', 'wr-muted')
      music.stop()
      tip.remove()
    }
  }, [story])

  return (
    <div ref={stage} className="wr-stage">
      {/* Shapes the slides share: the land of the two maps. */}
      <svg width="0" height="0" aria-hidden="true" className="absolute">
        <defs dangerouslySetInnerHTML={{ __html: story.defs }} />
      </svg>
      <div ref={safe} className="wr-safe">
        <div
          ref={fit}
          className="wr-fit"
          tabIndex={0}
          role="group"
          aria-label={`${story.name}: Električky Wrapped ${story.year}`}
          dangerouslySetInnerHTML={{ __html: html }}
        />
        {notice && (
          <div className="wr-toast" role="status">
            {notice}
          </div>
        )}
        <div className="sr-only" aria-live="polite">
          {where}
        </div>
      </div>
    </div>
  )
}

export default WrappedPlayer
