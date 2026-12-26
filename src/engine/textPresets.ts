import type {
  CaptionAnimationId,
  CaptionPresetId,
  CaptionSettings,
  SavedCaptionPreset,
  TextOverlayClip,
  TextStyleCore,
} from '../types/editor'

const SAVED_PRESETS_KEY = 'scribecut.savedPresets.v1'

export interface CaptionAnimationMeta {
  id: CaptionAnimationId
  name: string
  tagline: string
  /** CSS class from index.css that plays ONLY on hover (freecut pattern) */
  hoverClass: string
}

export const CAPTION_ANIMATIONS: CaptionAnimationMeta[] = [
  { id: 'pop', name: 'Pop', tagline: 'Snappy spring scale', hoverClass: 'sc-anim-pop' },
  { id: 'bounce', name: 'Bounce', tagline: 'Playful jump-in', hoverClass: 'sc-anim-bounce' },
  { id: 'slide-up', name: 'Slide Up', tagline: 'Clean upward rise', hoverClass: 'sc-anim-slide-up' },
  { id: 'zoom', name: 'Zoom', tagline: 'Punchy zoom focus', hoverClass: 'sc-anim-zoom' },
  { id: 'karaoke-pill', name: 'Highlight Pill', tagline: 'Active word pill', hoverClass: 'sc-anim-pill' },
  { id: 'glow-pulse', name: 'Glow Pulse', tagline: 'Neon pulse aura', hoverClass: 'sc-anim-glow' },
  { id: 'typewriter', name: 'Typewriter', tagline: 'Reveal word-by-word', hoverClass: 'sc-anim-typewriter' },
  { id: 'fade', name: 'Fade', tagline: 'Smooth editorial fade', hoverClass: 'sc-anim-fade' },
  { id: 'none', name: 'Static', tagline: 'No motion', hoverClass: '' },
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
    positionX: 50,
    positionY: 78,
    rotation: 0,
    animation: 'pop',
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

export interface TextOverlayTemplate {
  id: string
  name: string
  category: 'Title' | 'Lower Third' | 'Callout' | 'Neon' | 'Badge'
  sampleText: string
  style: TextStyleCore
}

/**
 * Curated standalone Text Overlay templates (inspired by freecut's TEXT_STYLE_PRESETS).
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
      animation: 'slide-up',
      stroke: { enabled: false, color: '#000000', width: 0 },
      shadow: { enabled: true, color: '#000000', opacity: 80, blur: 18, distance: 8, angle: 90 },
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
      animation: 'slide-up',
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
      animation: 'pop',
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
      stroke: { enabled: true, color: '#05070F', width: 6 },
      glow: { enabled: true, color: '#22D3EE', intensity: 90, range: 30 },
    }),
  },
  {
    id: 'poster-hook',
    name: 'Hook Banner',
    category: 'Callout',
    sampleText: '3 SECRETS',
    style: createBaseTextStyle({
      fontFamily: `'Anton', Impact, sans-serif`,
      fontSize: 132,
      fontWeight: 'normal',
      textCase: 'upper',
      color: '#FEF3C7',
      positionY: 24,
      animation: 'zoom',
      stroke: { enabled: true, color: '#7F1D1D', width: 10 },
      shadow: { enabled: true, color: '#000000', opacity: 90, blur: 12, distance: 8, angle: 90 },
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
