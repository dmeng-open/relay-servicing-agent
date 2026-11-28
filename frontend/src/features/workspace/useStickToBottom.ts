import { useCallback, useEffect, useRef, useState } from 'react'

const NEAR_BOTTOM_PX = 120

/**
 * Follow new content only while the reader is at the bottom. Scrolling up to read an earlier answer
 * stops the following, and `scrollToBottom` (for "Jump to latest" or after sending) resumes it.
 */
export function useStickToBottom<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const pinned = useRef(true)
  const [atBottom, setAtBottom] = useState(true)

  useEffect(() => {
    const el = ref.current
    const content = el?.firstElementChild
    if (!el || !content) return
    const onScroll = () => {
      const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX
      pinned.current = near
      setAtBottom(near)
    }
    const follow = new ResizeObserver(() => {
      if (pinned.current) el.scrollTop = el.scrollHeight
    })
    el.addEventListener('scroll', onScroll, { passive: true })
    follow.observe(content)
    return () => {
      el.removeEventListener('scroll', onScroll)
      follow.disconnect()
    }
  }, [])

  const scrollToBottom = useCallback(() => {
    const el = ref.current
    if (!el) return
    pinned.current = true
    setAtBottom(true)
    el.scrollTo({ top: el.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [])

  return { ref, atBottom, scrollToBottom }
}
