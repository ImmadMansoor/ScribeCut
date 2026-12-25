export function LightningBolt({
  className = '',
  glow = false,
  fill = '#FFFFFF',
}: {
  className?: string
  glow?: boolean
  fill?: string
}) {
  return (
    <svg
      viewBox="0 0 110 170"
      fill="none"
      aria-hidden="true"
      className={className}
      style={
        glow
          ? { filter: 'drop-shadow(0 0 18px rgba(198, 255, 52, 0.65))' }
          : undefined
      }
    >
      <path d="M72 0L8 88H52L28 170L104 66H58L72 0Z" fill={fill} />
    </svg>
  )
}

export function StarburstGlyph({
  className = '',
  fill = '#C6FF34',
}: {
  className?: string
  fill?: string
}) {
  return (
    <svg viewBox="0 0 40 40" fill="none" aria-hidden="true" className={className}>
      <path
        d="M20 0L23.5 14.5L36 6L27.5 18.5L40 20L27.5 23.5L36 34L23.5 27.5L20 40L16.5 27.5L4 34L12.5 23.5L0 20L12.5 18.5L4 6L16.5 14.5L20 0Z"
        fill={fill}
      />
    </svg>
  )
}

export function CircularStamp({ className = '' }: { className?: string }) {
  return (
    <div className={`relative w-20 h-20 flex items-center justify-center ${className}`}>
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full spin-slow"
        aria-hidden="true"
      >
        <defs>
          <path
            id="stampCircle"
            d="M 50, 50 m -37, 0 a 37,37 0 1,1 74,0 a 37,37 0 1,1 -74,0"
          />
        </defs>
        <text
          fill="#FFFFFF"
          fontSize="9.4"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
          letterSpacing="2.4"
        >
          <textPath href="#stampCircle">
            OFFLINE ENGINE • ZERO CLOUD • MIT •
          </textPath>
        </text>
      </svg>
      <div className="absolute w-7 h-7 rounded-full bg-[#C6FF34] text-black flex items-center justify-center">
        <StarburstGlyph className="w-4 h-4" fill="#000000" />
      </div>
    </div>
  )
}
