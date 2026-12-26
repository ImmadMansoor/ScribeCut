import type {
  CaptionAnimationId,
  CaptionPresetId,
  CaptionSettings,
  SavedCaptionPreset,
  TextOverlayClip,
  TextStyleCore,
} from '../types/editor'
import { createDefaultTextMotion } from './motionEngine'
import { createDefaultBubbleStyle } from './speechBubbles'

const SAVED_PRESETS_KEY = 'scribecut.savedPresets.v1'

export interface CaptionAnimationMeta {
  id: CaptionAnimationId
  name: string
  tagline: string
  /** CSS class from index.css that plays ONLY on hover (freecut pattern) */
  hoverClass: string
}

export const CAPTION_ANIMATIONS: CaptionAnimationMeta[] = [
  { id: 'none', name: 'None', tagline: 'No word animation', hoverClass: '' },
  { id: 'pop', name: 'Pop', tagline: 'Snappy spring scale', hoverClass: 'sc-anim-pop' },
  { id: 'bounce', name: 'Bounce', tagline: 'Playful jump-in', hoverClass: 'sc-anim-bounce' },
  { id: 'elastic', name: 'Elastic', tagline: 'Rubber-band word spring', hoverClass: 'sc-anim-elastic' },
  { id: 'slide-up', name: 'Slide Up', tagline: 'Clean upward rise', hoverClass: 'sc-anim-slide-up' },
  { id: 'zoom', name: 'Zoom', tagline: 'Punchy zoom focus', hoverClass: 'sc-anim-zoom' },
  { id: 'karaoke-pill', name: 'Highlight Pill', tagline: 'Active word pill', hoverClass: 'sc-anim-pill' },
  { id: 'glow-pulse', name: 'Glow Pulse', tagline: 'Neon pulse aura', hoverClass: 'sc-anim-glow' },
  { id: 'wave', name: 'Wave', tagline: 'Rhythmic word wave', hoverClass: 'sc-anim-wave' },
  { id: 'glitch', name: 'Glitch', tagline: 'Cyber RGB jitter', hoverClass: 'sc-anim-shake' },
  { id: 'typewriter', name: 'Typewriter', tagline: 'Reveal word-by-word', hoverClass: 'sc-anim-typewriter' },
  { id: 'fade', name: 'Fade', tagline: 'Smooth editorial fade', hoverClass: 'sc-anim-fade' },
]

export function createBaseTextStyle(
  overrides: Partial<TextStyleCore> = {}
): TextStyleCore {
  return {
    fontFamily: `'Montserrat', 'Inter', sans-serif`,
    fontSize: 100,
    fontWeight: 'black',
    italic: false,
    underline: false,
    textCase: 'upper',
    letterSpacing: 0,
    lineHeight: 1.24,
    textAlign: 'center',
    color: '#FFFFFF',
    activeColor: '#C6FF34',
    opacity: 100,
    blendMode: 'normal',
    positionX: 50,
    positionY: 78,
    rotation: 0,
    animation: 'pop',
    motion: createDefaultTextMotion(overrides.motion),
    bubble: createDefaultBubbleStyle(overrides.bubble),
    stroke: {
      enabled: true,
      color: '#000000',
      width: 10,
      ...(overrides.stroke ?? {}),
    },
    background: {
      enabled: false,
      mode: 'pill',
      color: '#090A0F',
      opacity: 82,
      radius: 14,
      padX: 18,
      padY: 10,
      offsetX: 0,
      offsetY: 0,
      ...(overrides.background ?? {}),
    },
    glow: {
      enabled: false,
      color: '#22D3EE',
      intensity: 60,
      range: 24,
      ...(overrides.glow ?? {}),
    },
    shadow: {
      enabled: true,
      color: '#000000',
      opacity: 82,
      blur: 10,
      distance: 6,
      angle: 90,
      ...(overrides.shadow ?? {}),
    },
    curve: {
      enabled: false,
      strength: 0,
      ...(overrides.curve ?? {}),
    },
    ...overrides,
    ...(overrides.motion ? { motion: createDefaultTextMotion(overrides.motion) } : {}),
    ...(overrides.bubble ? { bubble: createDefaultBubbleStyle(overrides.bubble) } : {}),
  }
}

export interface VisualCaptionPreset {
  id: CaptionPresetId
  name: string
  tagline: string
  swatchBg: string
  style: TextStyleCore
}

/**
 * 12 curated visual "Aa" caption presets (combining ScribeCut's viral presets +
 * MIT recipes inspired by walterlow/freecut's text-style-presets).
 */
export const VISUAL_CAPTION_PRESETS: VisualCaptionPreset[] = [
  {
    id: 'hormozi',
    name: 'Hormozi Bold',
    tagline: 'Heavy stroke + active pop',
    swatchBg: 'linear-gradient(135deg, #1b1912 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Montserrat', 'Inter', sans-serif`,
      fontWeight: 'black',
      textCase: 'upper',
      color: '#FFFFFF',
      activeColor: '#FACC15',
      animation: 'pop',
      stroke: { enabled: true, color: '#000000', width: 12 },
      shadow: { enabled: true, color: '#000000', opacity: 88, blur: 10, distance: 6, angle: 90 },
    }),
  },
  {
    id: 'submagic',
    name: 'Submagic Pill',
    tagline: 'Emerald active pill + pop',
    swatchBg: 'linear-gradient(135deg, #0b1f18 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Montserrat', 'Inter', sans-serif`,
      fontWeight: 'black',
      textCase: 'upper',
      color: '#FFFFFF',
      activeColor: '#34D399',
      animation: 'karaoke-pill',
      stroke: { enabled: true, color: '#000000', width: 9 },
      glow: { enabled: true, color: '#34D399', intensity: 45, range: 18 },
    }),
  },
  {
    id: 'mrbeast',
    name: 'MrBeast Punch',
    tagline: 'Comic display + bounce',
    swatchBg: 'linear-gradient(135deg, #24130a 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Bangers', 'Montserrat', sans-serif`,
      fontSize: 120,
      fontWeight: 'normal',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#FFFFFF',
      activeColor: '#FB923C',
      animation: 'bounce',
      stroke: { enabled: true, color: '#000000', width: 14 },
      shadow: { enabled: true, color: '#000000', opacity: 92, blur: 8, distance: 7, angle: 90 },
    }),
  },
  {
    id: 'minimal',
    name: 'Clean Glass',
    tagline: 'Frosted pill for tutorials',
    swatchBg: 'linear-gradient(135deg, #131627 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Inter', system-ui, sans-serif`,
      fontSize: 82,
      fontWeight: 'bold',
      textCase: 'none',
      color: '#F4F4F5',
      activeColor: '#818CF8',
      animation: 'slide-up',
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
      background: {
        enabled: true,
        mode: 'pill',
        color: '#0A0C12',
        opacity: 82,
        radius: 16,
        padX: 22,
        padY: 12,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'cinema',
    name: 'Cinema Serif',
    tagline: 'Editorial italic elegance',
    swatchBg: 'linear-gradient(135deg, #1c1914 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Playfair Display', Georgia, serif`,
      fontSize: 94,
      fontWeight: 'bold',
      italic: true,
      textCase: 'none',
      color: '#FAF7F0',
      activeColor: '#FDE68A',
      animation: 'fade',
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: true, color: '#000000', opacity: 90, blur: 16, distance: 5, angle: 90 },
    }),
  },
  {
    id: 'neon',
    name: 'Neon Cyber',
    tagline: 'Electric glow active word',
    swatchBg: 'linear-gradient(135deg, #0b1e28 0%, #1c0c24 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Goldman', sans-serif`,
      fontWeight: 'bold',
      textCase: 'upper',
      color: '#FFFFFF',
      activeColor: '#22D3EE',
      animation: 'glow-pulse',
      stroke: { enabled: true, color: '#05070F', width: 8 },
      glow: { enabled: true, color: '#22D3EE', intensity: 85, range: 28 },
    }),
  },
  {
    id: 'poster',
    name: 'Poster Impact',
    tagline: 'Tall Anton editorial drop',
    swatchBg: 'linear-gradient(135deg, #2b1010 0%, #0c090a 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Anton', Impact, sans-serif`,
      fontSize: 112,
      fontWeight: 'normal',
      textCase: 'upper',
      color: '#FEF3C7',
      activeColor: '#F87171',
      animation: 'zoom',
      stroke: { enabled: true, color: '#7F1D1D', width: 8 },
      shadow: { enabled: true, color: '#450A0A', opacity: 95, blur: 12, distance: 8, angle: 90 },
    }),
  },
  {
    id: 'outline-pill',
    name: 'Outline Pill',
    tagline: 'Dark pill + cyan border',
    swatchBg: 'linear-gradient(135deg, #0c1724 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Space Grotesk', system-ui, sans-serif`,
      fontSize: 84,
      fontWeight: 'bold',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#E2E8F0',
      activeColor: '#38BDF8',
      animation: 'pop',
      stroke: { enabled: true, color: '#0284C7', width: 3 },
      background: {
        enabled: true,
        mode: 'pill',
        color: '#0F172A',
        opacity: 90,
        radius: 26,
        padX: 24,
        padY: 11,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'gold-luxury',
    name: 'Gold Luxury',
    tagline: 'Warm gold cinematic glow',
    swatchBg: 'linear-gradient(135deg, #251d0d 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Bebas Neue', Impact, sans-serif`,
      fontSize: 116,
      fontWeight: 'normal',
      textCase: 'upper',
      letterSpacing: 3,
      color: '#F8E6B8',
      activeColor: '#F59E0B',
      animation: 'fade',
      stroke: { enabled: true, color: '#1C1408', width: 6 },
      glow: { enabled: true, color: '#F59E0B', intensity: 55, range: 20 },
    }),
  },
  {
    id: 'comic-pop',
    name: 'Acid Lime',
    tagline: 'High-contrast lime punch',
    swatchBg: 'linear-gradient(135deg, #1b2409 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Rubik', 'Inter', sans-serif`,
      fontWeight: 'black',
      textCase: 'upper',
      color: '#FFFFFF',
      activeColor: '#C6FF34',
      animation: 'karaoke-pill',
      stroke: { enabled: true, color: '#000000', width: 10 },
    }),
  },
  {
    id: 'retro-box',
    name: 'Highlighter Box',
    tagline: 'Solid yellow marker box',
    swatchBg: 'linear-gradient(135deg, #26220b 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Poppins', 'Inter', sans-serif`,
      fontSize: 88,
      fontWeight: 'bold',
      textCase: 'title',
      color: '#09090B',
      activeColor: '#7F3AED',
      animation: 'slide-up',
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
      background: {
        enabled: true,
        mode: 'box',
        color: '#FACC15',
        opacity: 96,
        radius: 8,
        padX: 18,
        padY: 10,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'clean-shadow',
    name: 'Creator Clean',
    tagline: 'Soft shadow YouTube sub',
    swatchBg: 'linear-gradient(135deg, #18181f 0%, #09090b 100%)',
    style: createBaseTextStyle({
      fontFamily: `'Poppins', 'Inter', sans-serif`,
      fontSize: 86,
      fontWeight: 'bold',
      textCase: 'none',
      color: '#FFFFFF',
      activeColor: '#FFFFFF',
      animation: 'fade',
      stroke: { enabled: true, color: '#000000', width: 4 },
      shadow: { enabled: true, color: '#000000', opacity: 90, blur: 14, distance: 6, angle: 90 },
    }),
  },
]

export function getVisualCaptionPreset(id: CaptionPresetId): VisualCaptionPreset {
  return VISUAL_CAPTION_PRESETS.find((p) => p.id === id) ?? VISUAL_CAPTION_PRESETS[0]
}

export function createDefaultCaptionSettings(): CaptionSettings {
  const base = getVisualCaptionPreset('hormozi').style
  return {
    ...base,
    activeColor: '#C6FF34',
    enabled: true,
    preset: 'hormozi',
    wordsPerLine: 3,
    uppercase: base.textCase === 'upper',
    showEmojis: true,
    applyToAll: true,
    groupOverrides: {},
  }
}

export type TextTemplateCategory =
  | 'Title'
  | 'Lower Third'
  | 'Social'
  | 'Callout'
  | 'Bubble'
  | 'Neon'
  | 'Badge'

export const TEXT_TEMPLATE_CATEGORIES: TextTemplateCategory[] = [
  'Title',
  'Lower Third',
  'Social',
  'Callout',
  'Bubble',
  'Neon',
  'Badge',
]

export interface TextOverlayTemplate {
  id: string
  name: string
  category: TextTemplateCategory
  sampleText: string
  style: TextStyleCore
}

/**
 * 16 categorized standalone Text Overlay templates (combining freecut MIT
 * recipes + CapCut-style Social, Lower Third, Speech Bubble, and Neon callouts).
 */
export const TEXT_OVERLAY_TEMPLATES: TextOverlayTemplate[] = [
  {
    id: 'clean-title',
    name: 'Clean Title',
    category: 'Title',
    sampleText: 'MAIN TITLE',
    style: createBaseTextStyle({
      fontFamily: `'Montserrat', 'Inter', sans-serif`,
      fontSize: 120,
      fontWeight: 'black',
      textCase: 'upper',
      positionY: 26,
      animation: 'none',
      motion: { inPreset: 'rise-blur', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.45, outDuration: 0.3, loopSpeed: 1 },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: true, color: '#000000', opacity: 80, blur: 18, distance: 8, angle: 90 },
    }),
  },
  {
    id: 'chapter-card',
    name: 'Chapter Card',
    category: 'Title',
    sampleText: 'PART 01 • THE HOOK',
    style: createBaseTextStyle({
      fontFamily: `'Playfair Display', Georgia, serif`,
      fontSize: 96,
      fontWeight: 'bold',
      italic: true,
      textCase: 'none',
      color: '#FAF7F0',
      positionY: 50,
      animation: 'none',
      motion: { inPreset: 'fade-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.5, outDuration: 0.4, loopSpeed: 1 },
      bubble: { id: 'quote-bracket', fillColor: '#090A0F', strokeColor: '#C6FF34', strokeWidth: 5, opacity: 78, padX: 34, padY: 20, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
    }),
  },
  {
    id: 'hype-slam',
    name: 'Hype Slam',
    category: 'Title',
    sampleText: 'WAIT FOR IT',
    style: createBaseTextStyle({
      fontFamily: `'Anton', Impact, sans-serif`,
      fontSize: 136,
      fontWeight: 'normal',
      textCase: 'upper',
      color: '#FFFFFF',
      positionY: 32,
      animation: 'none',
      motion: { inPreset: 'zoom-in', outPreset: 'pop-out', loopPreset: 'none', inDuration: 0.3, outDuration: 0.25, loopSpeed: 1 },
      stroke: { enabled: true, color: '#000000', width: 12 },
      shadow: { enabled: true, color: '#7F3AED', opacity: 95, blur: 0, distance: 8, angle: 120 },
    }),
  },
  {
    id: 'lower-third',
    name: 'Lower Third',
    category: 'Lower Third',
    sampleText: 'Alex Morgan — Founder',
    style: createBaseTextStyle({
      fontFamily: `'Inter', system-ui, sans-serif`,
      fontSize: 74,
      fontWeight: 'bold',
      textCase: 'none',
      textAlign: 'left',
      positionX: 34,
      positionY: 84,
      animation: 'none',
      motion: { inPreset: 'slide-in-left', outPreset: 'slide-out-left', loopPreset: 'none', inDuration: 0.4, outDuration: 0.3, loopSpeed: 1 },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
      background: {
        enabled: true,
        mode: 'box',
        color: '#111827',
        opacity: 92,
        radius: 10,
        padX: 22,
        padY: 12,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'podcast-nameplate',
    name: 'Podcast Guest',
    category: 'Lower Third',
    sampleText: '@CREATOR • HOST',
    style: createBaseTextStyle({
      fontFamily: `'Space Grotesk', system-ui, sans-serif`,
      fontSize: 68,
      fontWeight: 'bold',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#090A0F',
      positionX: 30,
      positionY: 85,
      animation: 'none',
      motion: { inPreset: 'slide-in-up', outPreset: 'slide-out-down', loopPreset: 'none', inDuration: 0.35, outDuration: 0.28, loopSpeed: 1 },
      bubble: { id: 'tape-strip', fillColor: '#C6FF34', strokeColor: '#090A0F', strokeWidth: 3, opacity: 98, padX: 26, padY: 12, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
    }),
  },
  {
    id: 'subscribe-cta',
    name: 'Subscribe Pill',
    category: 'Social',
    sampleText: 'SUBSCRIBE 🔔',
    style: createBaseTextStyle({
      fontFamily: `'Montserrat', 'Inter', sans-serif`,
      fontSize: 78,
      fontWeight: 'black',
      textCase: 'upper',
      letterSpacing: 1.5,
      color: '#FFFFFF',
      positionX: 50,
      positionY: 84,
      animation: 'none',
      motion: { inPreset: 'elastic-in', outPreset: 'pop-out', loopPreset: 'pulse', inDuration: 0.45, outDuration: 0.25, loopSpeed: 1.1 },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: true, color: '#000000', opacity: 70, blur: 14, distance: 6, angle: 90 },
      background: {
        enabled: true,
        mode: 'pill',
        color: '#EF4444',
        opacity: 100,
        radius: 30,
        padX: 26,
        padY: 12,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'vlog-timestamp',
    name: 'Vlog Stamp',
    category: 'Social',
    sampleText: 'DAY 04 • TOKYO',
    style: createBaseTextStyle({
      fontFamily: `'JetBrains Mono', monospace`,
      fontSize: 64,
      fontWeight: 'bold',
      textCase: 'upper',
      letterSpacing: 3,
      color: '#FFFFFF',
      positionX: 24,
      positionY: 14,
      animation: 'typewriter',
      motion: { inPreset: 'fade-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.3, outDuration: 0.25, loopSpeed: 1 },
      stroke: { enabled: false, color: '#000000', width: 0 },
      background: {
        enabled: true,
        mode: 'box',
        color: '#090A0F',
        opacity: 80,
        radius: 4,
        padX: 16,
        padY: 8,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'breaking-badge',
    name: 'Breaking Badge',
    category: 'Badge',
    sampleText: 'PRO TIP',
    style: createBaseTextStyle({
      fontFamily: `'Space Grotesk', system-ui, sans-serif`,
      fontSize: 72,
      fontWeight: 'black',
      textCase: 'upper',
      letterSpacing: 3,
      color: '#000000',
      positionX: 24,
      positionY: 16,
      animation: 'none',
      motion: { inPreset: 'pop-in', outPreset: 'pop-out', loopPreset: 'none', inDuration: 0.35, outDuration: 0.25, loopSpeed: 1 },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
      background: {
        enabled: true,
        mode: 'pill',
        color: '#C6FF34',
        opacity: 100,
        radius: 22,
        padX: 20,
        padY: 9,
        offsetX: 0,
        offsetY: 0,
      },
    }),
  },
  {
    id: 'ribbon-badge',
    name: 'Ribbon Banner',
    category: 'Badge',
    sampleText: 'NEW UPDATE',
    style: createBaseTextStyle({
      fontFamily: `'Montserrat', 'Inter', sans-serif`,
      fontSize: 82,
      fontWeight: 'black',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#FFFFFF',
      positionY: 20,
      animation: 'none',
      motion: { inPreset: 'drop-in', outPreset: 'slide-out-up', loopPreset: 'none', inDuration: 0.45, outDuration: 0.3, loopSpeed: 1 },
      bubble: { id: 'ribbon-banner', fillColor: '#7F3AED', strokeColor: '#FFFFFF', strokeWidth: 3, opacity: 98, padX: 38, padY: 14, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
    }),
  },
  {
    id: 'comic-speech-tpl',
    name: 'Comic React',
    category: 'Bubble',
    sampleText: 'WAIT WHAT?!',
    style: createBaseTextStyle({
      fontFamily: `'Bangers', 'Montserrat', sans-serif`,
      fontSize: 96,
      fontWeight: 'normal',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#090A0F',
      positionX: 62,
      positionY: 26,
      animation: 'none',
      motion: { inPreset: 'pop-in', outPreset: 'pop-out', loopPreset: 'wobble', inDuration: 0.32, outDuration: 0.25, loopSpeed: 0.9 },
      bubble: { id: 'classic-speech', fillColor: '#FFFFFF', strokeColor: '#090A0F', strokeWidth: 5, opacity: 98, padX: 32, padY: 18, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
    }),
  },
  {
    id: 'shout-burst-tpl',
    name: 'Manga Boom',
    category: 'Bubble',
    sampleText: 'NO WAY!',
    style: createBaseTextStyle({
      fontFamily: `'Bangers', 'Montserrat', sans-serif`,
      fontSize: 102,
      fontWeight: 'normal',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#090A0F',
      positionX: 50,
      positionY: 28,
      animation: 'none',
      motion: { inPreset: 'elastic-in', outPreset: 'zoom-out', loopPreset: 'shake', inDuration: 0.35, outDuration: 0.22, loopSpeed: 0.9 },
      bubble: { id: 'shout-burst', fillColor: '#FACC15', strokeColor: '#090A0F', strokeWidth: 5, opacity: 100, padX: 38, padY: 24, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
    }),
  },
  {
    id: 'chat-reply-tpl',
    name: 'Chat Reply',
    category: 'Bubble',
    sampleText: 'link in bio 👇',
    style: createBaseTextStyle({
      fontFamily: `'Inter', system-ui, sans-serif`,
      fontSize: 74,
      fontWeight: 'bold',
      textCase: 'none',
      color: '#FFFFFF',
      positionX: 34,
      positionY: 72,
      animation: 'none',
      motion: { inPreset: 'slide-in-up', outPreset: 'fade-out', loopPreset: 'float-drift', inDuration: 0.35, outDuration: 0.25, loopSpeed: 0.8 },
      bubble: { id: 'chat-pill', fillColor: '#2563EB', strokeColor: '#93C5FD', strokeWidth: 2, opacity: 98, padX: 28, padY: 16, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
    }),
  },
  {
    id: 'sticky-reminder',
    name: 'Sticky Note',
    category: 'Bubble',
    sampleText: 'DON\'T FORGET!',
    style: createBaseTextStyle({
      fontFamily: `'Poppins', 'Inter', sans-serif`,
      fontSize: 78,
      fontWeight: 'black',
      textCase: 'upper',
      color: '#18181B',
      rotation: -4,
      positionX: 72,
      positionY: 26,
      animation: 'none',
      motion: { inPreset: 'spin-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.42, outDuration: 0.28, loopSpeed: 1 },
      bubble: { id: 'sticky-note', fillColor: '#FDE047', strokeColor: '#CA8A04', strokeWidth: 3, opacity: 98, padX: 28, padY: 20, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: false, color: '#000000', opacity: 0, blur: 0, distance: 0, angle: 90 },
    }),
  },
  {
    id: 'neon-callout',
    name: 'Neon Cyber',
    category: 'Neon',
    sampleText: 'WATCH THIS',
    style: createBaseTextStyle({
      fontFamily: `'Goldman', sans-serif`,
      fontSize: 108,
      fontWeight: 'bold',
      textCase: 'upper',
      color: '#22D3EE',
      positionY: 22,
      animation: 'glow-pulse',
      motion: { inPreset: 'fade-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.35, outDuration: 0.25, loopSpeed: 1 },
      stroke: { enabled: true, color: '#05070F', width: 6 },
      glow: { enabled: true, color: '#22D3EE', intensity: 90, range: 30 },
    }),
  },
  {
    id: 'cyber-hud-alert',
    name: 'Cyber HUD',
    category: 'Neon',
    sampleText: 'SYSTEM ONLINE',
    style: createBaseTextStyle({
      fontFamily: `'JetBrains Mono', monospace`,
      fontSize: 76,
      fontWeight: 'bold',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#E0F2FE',
      positionY: 20,
      animation: 'none',
      motion: { inPreset: 'flip-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.4, outDuration: 0.25, loopSpeed: 1 },
      bubble: { id: 'cyber-hud', fillColor: '#090D18', strokeColor: '#22D3EE', strokeWidth: 4, opacity: 92, padX: 32, padY: 16, flipX: false },
      stroke: { enabled: false, color: '#000000', width: 0 },
      glow: { enabled: true, color: '#22D3EE', intensity: 55, range: 16 },
    }),
  },
  {
    id: 'curved-arc',
    name: 'Curved Arc',
    category: 'Callout',
    sampleText: 'SUBSCRIBE NOW',
    style: createBaseTextStyle({
      fontFamily: `'Poppins', 'Inter', sans-serif`,
      fontSize: 96,
      fontWeight: 'black',
      textCase: 'upper',
      letterSpacing: 2,
      color: '#FACC15',
      positionY: 24,
      animation: 'bounce',
      motion: { inPreset: 'bounce-in', outPreset: 'fade-out', loopPreset: 'none', inDuration: 0.42, outDuration: 0.25, loopSpeed: 1 },
      stroke: { enabled: true, color: '#000000', width: 9 },
      curve: { enabled: true, strength: 35 },
    }),
  },
]

export function createTextOverlayFromTemplate(
  template: TextOverlayTemplate,
  startSec: number,
  durationSec = 3.0
): TextOverlayClip {
  const safeStart = Math.max(0, startSec)
  return {
    id: `text-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: template.sampleText,
    timelineStart: safeStart,
    timelineEnd: safeStart + Math.max(0.5, durationSec),
    style: structuredClone(template.style),
  }
}

export function loadSavedPresets(): SavedCaptionPreset[] {
  try {
    const raw = window.localStorage.getItem(SAVED_PRESETS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as SavedCaptionPreset[]) : []
  } catch {
    return []
  }
}

export function persistSavedPresets(presets: SavedCaptionPreset[]): void {
  try {
    window.localStorage.setItem(SAVED_PRESETS_KEY, JSON.stringify(presets))
  } catch {
    // Ignore storage quota errors
  }
}
