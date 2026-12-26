import { useEffect, useRef, useState } from 'react'

interface ResizeHandleProps {
  orientation: 'vertical' | 'horizontal'
  ariaLabel: string
  onDrag: (deltaPx: number) => void
  onReset?: () => void
  className?: string
}

/**
 * Architectural 1px hairline split-pane divider with an enlarged invisible grab zone,
 * Pointer Capture tracking (zero lag across video/canvas), acid-lime hover/drag accent,
 * keyboard nudging, and double-click to reset proportions.
 */
export function ResizeHandle({
  orientation,
  ariaLabel,
  onDrag,
  onReset,
  className = '',
}: ResizeHandleProps) {
  const [dragging, setDragging] = useState(false)
  const lastPosRef = useRef<number | null>(null)
  const onDragRef = useRef(onDrag)

  useEffect(() => {
    onDragRef.current = onDrag
  }, [onDrag])

  useEffect(() => {
    if (!dragging) return
    const prevCursor = document.body.style.cursor
    const prevSelect = document.body.style.userSelect
    document.body.style.cursor =
      orientation === 'vertical' ? 'col-resize' : 'row-resize'
    document.body.style.userSelect = 'none'

    return () => {
      document.body.style.cursor = prevCursor
      document.body.style.userSelect = prevSelect
    }
  }, [dragging, orientation])

  const isVertical = orientation === 'vertical'

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={ariaLabel}
      title="Drag to resize • Double-click to reset"
      onDoubleClick={(e) => {
        e.preventDefault()
        onReset?.()
      }}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        lastPosRef.current = isVertical ? e.clientX : e.clientY
        setDragging(true)
      }}
      onPointerMove={(e) => {
        if (lastPosRef.current === null) return
        const pos = isVertical ? e.clientX : e.clientY
        const delta = pos - lastPosRef.current
        if (delta !== 0) {
          lastPosRef.current = pos
          onDragRef.current(delta)
        }
      }}
      onPointerUp={(e) => {
        if (lastPosRef.current === null) return
        lastPosRef.current = null
        setDragging(false)
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
      }}
      onPointerCancel={() => {
        lastPosRef.current = null
        setDragging(false)
      }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 16
        if (isVertical && e.key === 'ArrowLeft') {
          e.preventDefault()
          onDragRef.current(-step)
        } else if (isVertical && e.key === 'ArrowRight') {
          e.preventDefault()
          onDragRef.current(step)
        } else if (!isVertical && e.key === 'ArrowUp') {
          e.preventDefault()
          onDragRef.current(-step)
        } else if (!isVertical && e.key === 'ArrowDown') {
          e.preventDefault()
          onDragRef.current(step)
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onReset?.()
        }
      }}
      className={`group relative shrink-0 select-none outline-none z-20 ${
        isVertical
          ? 'w-[1px] cursor-col-resize'
          : 'h-[1px] cursor-row-resize'
      } ${dragging ? 'bg-[#C6FF34]' : 'bg-[#222229] hover:bg-[#C6FF34]'} transition-colors ${className}`}
    >
      {/* Enlarged invisible grab hit-zone so edge dragging feels effortless */}
      <div
        className={`absolute ${
          isVertical ? '-inset-x-1.5 inset-y-0' : '-inset-y-1.5 inset-x-0'
        }`}
      />

      {/* Crisp centered studio grip indicator on hover / active drag */}
      <div
        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 transition-opacity duration-150 ${
          isVertical ? 'w-[5px] h-10' : 'h-[5px] w-12'
        } ${
          dragging
            ? 'opacity-100 bg-[#C6FF34] shadow-[0_0_10px_rgba(198,255,52,0.55)]'
            : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 bg-[#C6FF34]'
        }`}
      />
    </div>
  )
}
