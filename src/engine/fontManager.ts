import type { CustomFontEntry } from '../types/editor'

export interface FontOption {
  id: string
  name: string
  family: string
  category: 'Display' | 'Sans' | 'Serif' | 'Handwritten' | 'Mono' | 'Custom'
}

export const FONT_PREVIEW_PANGRAM =
  'The quick brown fox jumps over the lazy dog'

export const BUILT_IN_FONTS: FontOption[] = [
  {
    id: 'montserrat',
    name: 'Montserrat',
    family: `'Montserrat', 'Inter', sans-serif`,
    category: 'Sans',
  },
  {
    id: 'inter',
    name: 'Inter',
    family: `'Inter', system-ui, sans-serif`,
    category: 'Sans',
  },
  {
    id: 'poppins',
    name: 'Poppins',
    family: `'Poppins', 'Inter', sans-serif`,
    category: 'Sans',
  },
  {
    id: 'rubik',
    name: 'Rubik',
    family: `'Rubik', 'Inter', sans-serif`,
    category: 'Sans',
  },
  {
    id: 'space-grotesk',
    name: 'Space Grotesk',
    family: `'Space Grotesk', system-ui, sans-serif`,
    category: 'Sans',
  },
  {
    id: 'anton',
    name: 'Anton',
    family: `'Anton', Impact, sans-serif`,
    category: 'Display',
  },
  {
    id: 'bebas-neue',
    name: 'Bebas Neue',
    family: `'Bebas Neue', Impact, sans-serif`,
    category: 'Display',
  },
  {
    id: 'bangers',
    name: 'Bangers',
    family: `'Bangers', 'Montserrat', sans-serif`,
    category: 'Display',
  },
  {
    id: 'oswald',
    name: 'Oswald',
    family: `'Oswald', sans-serif`,
    category: 'Display',
  },
  {
    id: 'syne',
    name: 'Syne',
    family: `'Syne', sans-serif`,
    category: 'Display',
  },
  {
    id: 'goldman',
    name: 'Goldman',
    family: `'Goldman', sans-serif`,
    category: 'Display',
  },
  {
    id: 'playfair',
    name: 'Playfair Display',
    family: `'Playfair Display', Georgia, serif`,
    category: 'Serif',
  },
  {
    id: 'permanent-marker',
    name: 'Permanent Marker',
    family: `'Permanent Marker', cursive`,
    category: 'Handwritten',
  },
  {
    id: 'jetbrains-mono',
    name: 'JetBrains Mono',
    family: `'JetBrains Mono', monospace`,
    category: 'Mono',
  },
]

const VALID_FONT_EXTENSIONS = /\.(ttf|otf|woff|woff2)$/i

export function isSupportedFontFile(file: File): boolean {
  return VALID_FONT_EXTENSIONS.test(file.name)
}

/**
 * Loads a local .ttf / .otf / .woff / .woff2 font completely offline using the
 * browser's FontFace API so it immediately renders in both UI previews and 2D Canvas export.
 */
export async function loadCustomFontFile(file: File): Promise<CustomFontEntry> {
  if (!isSupportedFontFile(file)) {
    throw new Error('Please upload a .ttf, .otf, .woff, or .woff2 font file.')
  }

  const baseName = file.name
    .replace(VALID_FONT_EXTENSIONS, '')
    .replace(/[_-]+/g, ' ')
    .trim()
  const displayName = baseName || 'Custom Font'
  const safeFamilyId = `SCFont_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
  const buffer = await file.arrayBuffer()

  const face = new FontFace(safeFamilyId, buffer)
  await face.load()
  document.fonts.add(face)

  return {
    id: safeFamilyId,
    name: displayName,
    family: `'${safeFamilyId}', 'Inter', sans-serif`,
    fileName: file.name,
  }
}

export function getAllFontOptions(customFonts: CustomFontEntry[]): FontOption[] {
  const customOptions: FontOption[] = customFonts.map((f) => ({
    id: f.id,
    name: f.name,
    family: f.family,
    category: 'Custom',
  }))
  return [...customOptions, ...BUILT_IN_FONTS]
}

export function findFontDisplayName(
  family: string,
  customFonts: CustomFontEntry[]
): string {
  const all = getAllFontOptions(customFonts)
  const exact = all.find((f) => f.family === family)
  if (exact) return exact.name
  const cleaned = family.split(',')[0]?.replace(/['"]/g, '').trim()
  return cleaned || 'Montserrat'
}
