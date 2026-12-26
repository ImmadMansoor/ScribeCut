import { memo, useCallback, useEffect, useRef } from 'react'
import {
  applyTransitionEasing,
  getTransitionSampleFrames,
  renderTransitionCanvas,
} from '../engine/transitionEngine'
import type { TransitionId } from '../types/editor'

interface TransitionPreviewTileProps {
  transitionId: TransitionId
  posterProgress: number
  active: boolean
}

const SWEEP_MS = 1050
const W = 128
const H = 72

/**
 * Animated A -> B transition thumbnail ported from freecut's TransitionPreview pattern.
 * Shows a crisp resting poster frame at idle and seamlessly ping-pongs 0 -> 1 -> 0 on hover.
 */
export const TransitionPreviewTile = memo(function TransitionPreviewTile({
  transitionId,
  posterProgress,
  active,
}: TransitionPreviewTileProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const draw = useCallback(
    (progress: number) => {
      const canvas = canvasRef.current
      const samples = getTransitionSampleFrames()
      if (!canvas || !samples) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.clearRect(0, 0, W, H)
      renderTransitionCanvas(
        ctx,
        samples.a,
        samples.b,
        transitionId,
        applyTransitionEasing(progress, 'ease-in-out'),
        W,
        H
      )
    },
    [transitionId]
  )

  useEffect(() => {
    draw(posterProgress)
  }, [draw, posterProgress])

  useEffect(() => {
    if (!active) return
    let rafId = 0
    let start = 0
    const tick = (now: number) => {
      if (!start) start = now
      const phase = ((now - start) % (SWEEP_MS * 2)) / SWEEP_MS
      draw(phase <= 1 ? phase : 2 - phase)
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(rafId)
      draw(posterProgress)
    }
  }, [active, draw, posterProgress])

  return (
    <canvas
      ref={canvasRef}
      width={W}
      height={H}
      className="w-full aspect-video bg-black border border-[#1E1E26]"
      aria-hidden="true"
    />
  )
})
