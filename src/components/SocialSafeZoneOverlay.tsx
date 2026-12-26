import {
  Bookmark,
  Camera,
  Heart,
  Home,
  MessageCircle,
  MoreHorizontal,
  MoreVertical,
  Music2,
  Plus,
  Search,
  Send,
  Share2,
  ThumbsDown,
  ThumbsUp,
  User,
} from 'lucide-react'
import type { SocialPreviewPlatform } from '../types/editor'

interface SocialSafeZoneOverlayProps {
  platform: SocialPreviewPlatform
}

/**
 * Non-destructive social media UI & safe-zone preview overlay (never burned into export).
 * Helps keep captions, logos, and faces clear of platform buttons and descriptions.
 */
export function SocialSafeZoneOverlay({ platform }: SocialSafeZoneOverlayProps) {
  if (platform === 'none') return null

  if (platform === 'tiktok') {
    return (
      <div
        aria-hidden="true"
        className="sc-preserve-dark pointer-events-none absolute inset-0 flex flex-col justify-between text-white/90 select-none overflow-hidden"
        style={{
          fontSize: 'clamp(7px, 2.6cqw, 12px)',
          containerType: 'inline-size',
        }}
      >
        {/* Top bar */}
        <div className="flex items-center justify-between px-[5%] pt-[4%] bg-gradient-to-b from-black/45 via-black/15 to-transparent pb-[6%]">
          <span className="w-[10%] text-[0.75em] font-semibold opacity-70">LIVE</span>
          <div className="flex items-center gap-[0.9em] text-[0.85em] font-semibold">
            <span className="opacity-65">Following</span>
            <span className="relative text-white">
              For You
              <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-[1.4em] h-[2px] bg-white rounded-full" />
            </span>
          </div>
          <Search className="w-[1.25em] h-[1.25em] opacity-85" />
        </div>

        {/* Middle right action rail + bottom caption zone */}
        <div className="relative flex flex-col justify-end bg-gradient-to-t from-black/55 via-black/15 to-transparent pt-[12%]">
          {/* Right vertical action stack */}
          <div className="absolute right-[3%] bottom-[13%] flex flex-col items-center gap-[0.85em] drop-shadow">
            <div className="relative flex flex-col items-center mb-[0.2em]">
              <div className="w-[2.6em] h-[2.6em] rounded-full bg-zinc-700/80 border border-white/80 flex items-center justify-center">
                <User className="w-[1.4em] h-[1.4em]" />
              </div>
              <span className="-mt-[0.55em] w-[1.15em] h-[1.15em] rounded-full bg-[#FE2C55] flex items-center justify-center text-white">
                <Plus className="w-[0.8em] h-[0.8em] stroke-[3]" />
              </span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <Heart className="w-[1.85em] h-[1.85em] fill-white/85" />
              <span className="text-[0.65em] font-medium">124K</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <MessageCircle className="w-[1.8em] h-[1.8em] fill-white/85" />
              <span className="text-[0.65em] font-medium">1,420</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <Bookmark className="w-[1.7em] h-[1.7em] fill-white/85" />
              <span className="text-[0.65em] font-medium">8,912</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <Share2 className="w-[1.7em] h-[1.7em]" />
              <span className="text-[0.65em] font-medium">Share</span>
            </div>
            <div className="w-[2.2em] h-[2.2em] rounded-full bg-zinc-900 border-[0.25em] border-zinc-700/90 flex items-center justify-center mt-[0.2em]">
              <Music2 className="w-[0.9em] h-[0.9em] text-white/85" />
            </div>
          </div>

          {/* Bottom left handle & description */}
          <div className="px-[4%] pb-[3%] pr-[20%] space-y-[0.25em] drop-shadow">
            <div className="text-[0.95em] font-bold">@scribecut</div>
            <div className="text-[0.75em] leading-snug opacity-85 line-clamp-2">
              Keep captions &amp; key text above this safe zone preview.
            </div>
            <div className="flex items-center gap-[0.35em] text-[0.7em] opacity-80">
              <Music2 className="w-[0.95em] h-[0.95em]" />
              <span>Original sound — creator</span>
            </div>
          </div>

          {/* Bottom nav bar */}
          <div className="flex items-center justify-around py-[2.5%] border-t border-white/10 bg-black/50 text-[0.6em] opacity-80">
            <span className="flex flex-col items-center gap-0.5">
              <Home className="w-[1.5em] h-[1.5em]" />
              Home
            </span>
            <span className="opacity-60">Friends</span>
            <span className="px-[0.7em] py-[0.15em] rounded bg-white text-black font-bold text-[1.15em]">
              +
            </span>
            <span className="opacity-60">Inbox</span>
            <span className="flex flex-col items-center gap-0.5 opacity-60">
              <User className="w-[1.45em] h-[1.45em]" />
              Profile
            </span>
          </div>
        </div>

        {/* Subtle dashed safe-zone border */}
        <div className="absolute inset-x-[4%] top-[10%] bottom-[19%] right-[16%] border border-dashed border-[#25F4EE]/35 rounded-sm" />
      </div>
    )
  }

  if (platform === 'shorts') {
    return (
      <div
        aria-hidden="true"
        className="sc-preserve-dark pointer-events-none absolute inset-0 flex flex-col justify-between text-white/90 select-none overflow-hidden"
        style={{
          fontSize: 'clamp(7px, 2.6cqw, 12px)',
          containerType: 'inline-size',
        }}
      >
        {/* Top bar */}
        <div className="flex items-center justify-end gap-[0.9em] px-[4%] pt-[4%] bg-gradient-to-b from-black/45 to-transparent pb-[5%]">
          <Search className="w-[1.25em] h-[1.25em]" />
          <MoreVertical className="w-[1.25em] h-[1.25em]" />
        </div>

        {/* Bottom chrome */}
        <div className="relative flex flex-col justify-end bg-gradient-to-t from-black/60 via-black/15 to-transparent pt-[12%]">
          {/* Right action rail */}
          <div className="absolute right-[3%] bottom-[12%] flex flex-col items-center gap-[0.85em] drop-shadow">
            <div className="flex flex-col items-center gap-[0.1em]">
              <ThumbsUp className="w-[1.65em] h-[1.65em]" />
              <span className="text-[0.65em]">18K</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <ThumbsDown className="w-[1.65em] h-[1.65em]" />
              <span className="text-[0.65em]">Dislike</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <MessageCircle className="w-[1.65em] h-[1.65em]" />
              <span className="text-[0.65em]">412</span>
            </div>
            <div className="flex flex-col items-center gap-[0.1em]">
              <Share2 className="w-[1.65em] h-[1.65em]" />
              <span className="text-[0.65em]">Share</span>
            </div>
            <div className="w-[2em] h-[2em] rounded-md bg-zinc-800/90 border border-white/60 flex items-center justify-center">
              <Music2 className="w-[0.9em] h-[0.9em]" />
            </div>
          </div>

          {/* Channel + Subscribe */}
          <div className="px-[4%] pb-[4%] pr-[20%] space-y-[0.35em] drop-shadow">
            <div className="flex items-center gap-[0.45em]">
              <span className="w-[1.7em] h-[1.7em] rounded-full bg-red-600/90 border border-white/70 flex items-center justify-center">
                <User className="w-[1em] h-[1em]" />
              </span>
              <span className="text-[0.82em] font-semibold">@scribecut</span>
              <span className="px-[0.65em] py-[0.15em] rounded-full bg-white text-black text-[0.65em] font-bold">
                Subscribe
              </span>
            </div>
            <div className="text-[0.76em] opacity-85 line-clamp-2">
              YouTube Shorts safe-zone preview
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-[2px] bg-white/25">
            <div className="w-[38%] h-full bg-[#FF0033]" />
          </div>
        </div>

        <div className="absolute inset-x-[4%] top-[10%] bottom-[16%] right-[16%] border border-dashed border-[#FF0033]/35 rounded-sm" />
      </div>
    )
  }

  // Instagram Reels
  return (
    <div
      aria-hidden="true"
      className="sc-preserve-dark pointer-events-none absolute inset-0 flex flex-col justify-between text-white/90 select-none overflow-hidden"
      style={{
        fontSize: 'clamp(7px, 2.6cqw, 12px)',
        containerType: 'inline-size',
      }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between px-[5%] pt-[4%] bg-gradient-to-b from-black/45 to-transparent pb-[5%]">
        <span className="text-[1em] font-bold">Reels</span>
        <Camera className="w-[1.35em] h-[1.35em]" />
      </div>

      {/* Bottom chrome */}
      <div className="relative flex flex-col justify-end bg-gradient-to-t from-black/55 via-black/15 to-transparent pt-[12%]">
        <div className="absolute right-[3%] bottom-[6%] flex flex-col items-center gap-[0.85em] drop-shadow">
          <div className="flex flex-col items-center gap-[0.1em]">
            <Heart className="w-[1.7em] h-[1.7em]" />
            <span className="text-[0.65em]">42K</span>
          </div>
          <div className="flex flex-col items-center gap-[0.1em]">
            <MessageCircle className="w-[1.7em] h-[1.7em]" />
            <span className="text-[0.65em]">680</span>
          </div>
          <Send className="w-[1.6em] h-[1.6em]" />
          <MoreHorizontal className="w-[1.5em] h-[1.5em]" />
          <div className="w-[1.9em] h-[1.9em] rounded-md bg-zinc-800/90 border border-white/70 flex items-center justify-center">
            <Music2 className="w-[0.85em] h-[0.85em]" />
          </div>
        </div>

        <div className="px-[4%] pb-[4%] pr-[19%] space-y-[0.35em] drop-shadow">
          <div className="flex items-center gap-[0.45em]">
            <span className="w-[1.7em] h-[1.7em] rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 flex items-center justify-center border border-white/70">
              <User className="w-[0.95em] h-[0.95em]" />
            </span>
            <span className="text-[0.82em] font-semibold">scribecut</span>
            <span className="px-[0.6em] py-[0.1em] rounded border border-white/70 text-[0.64em] font-semibold">
              Follow
            </span>
          </div>
          <div className="text-[0.74em] opacity-85 line-clamp-2">
            Instagram Reels safe-zone preview
          </div>
          <div className="inline-flex items-center gap-[0.35em] px-[0.6em] py-[0.18em] rounded-full bg-black/45 border border-white/20 text-[0.66em]">
            <Music2 className="w-[0.9em] h-[0.9em]" />
            <span>Original audio</span>
          </div>
        </div>
      </div>

      <div className="absolute inset-x-[4%] top-[10%] bottom-[17%] right-[16%] border border-dashed border-[#E1306C]/35 rounded-sm" />
    </div>
  )
}
