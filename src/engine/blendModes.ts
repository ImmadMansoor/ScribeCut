/**
 * ScribeCut CapCut / Premiere Layer Blend Modes
 *
 * Catalog & Canvas2D mapping adapted from Augani/openreel-video (MIT):
 * `packages/core/src/motion/motion-blend-modes.ts` & `BlendModeSelectItems.tsx`
 */

import type { BlendModeId } from '../types/editor'

export interface BlendModeMeta {
  id: BlendModeId
  name: string
  shortName: string
  description: string
  canvasOp: GlobalCompositeOperation
}

export interface BlendModeGroup {
  label: 'Normal' | 'Darken' | 'Lighten' | 'Contrast' | 'Invert' | 'Color'
  modes: BlendModeMeta[]
}

export const BLEND_MODE_GROUPS: BlendModeGroup[] = [
  {
    label: 'Normal',
    modes: [
      {
        id: 'normal',
        name: 'Normal',
        shortName: 'Normal',
        description: 'Standard opaque layer compositing',
        canvasOp: 'source-over',
      },
    ],
  },
  {
    label: 'Darken',
    modes: [
      {
        id: 'darken',
        name: 'Darken',
        shortName: 'Darken',
        description: 'Keeps darker pixels from text or video',
        canvasOp: 'darken',
      },
      {
        id: 'multiply',
        name: 'Multiply',
        shortName: 'Multiply',
        description: 'Deepens shadows and removes pure white',
        canvasOp: 'multiply',
      },
      {
        id: 'color-burn',
        name: 'Color Burn',
        shortName: 'Burn',
        description: 'High-contrast dark burnt film ink look',
        canvasOp: 'color-burn',
      },
    ],
  },
  {
    label: 'Lighten',
    modes: [
      {
        id: 'lighten',
        name: 'Lighten',
        shortName: 'Lighten',
        description: 'Keeps brighter pixels from text or video',
        canvasOp: 'lighten',
      },
      {
        id: 'screen',
        name: 'Screen',
        shortName: 'Screen',
        description: 'Bright airy glow, hides pure black',
        canvasOp: 'screen',
      },
      {
        id: 'color-dodge',
        name: 'Color Dodge',
        shortName: 'Dodge',
        description: 'Intense luminous highlight bloom',
        canvasOp: 'color-dodge',
      },
      {
        id: 'linear-dodge',
        name: 'Linear Dodge (Add)',
        shortName: 'Add',
        description: 'Additive neon light projection',
        canvasOp: 'lighter',
      },
    ],
  },
  {
    label: 'Contrast',
    modes: [
      {
        id: 'overlay',
        name: 'Overlay',
        shortName: 'Overlay',
        description: 'Classic CapCut cinematic text blend',
        canvasOp: 'overlay',
      },
      {
        id: 'soft-light',
        name: 'Soft Light',
        shortName: 'Soft',
        description: 'Subtle diffused contrast tint',
        canvasOp: 'soft-light',
      },
      {
        id: 'hard-light',
        name: 'Hard Light',
        shortName: 'Hard',
        description: 'Punchy spotlight contrast blend',
        canvasOp: 'hard-light',
      },
    ],
  },
  {
    label: 'Invert',
    modes: [
      {
        id: 'difference',
        name: 'Difference',
        shortName: 'Diff',
        description: 'Auto-inverting viral high-contrast text',
        canvasOp: 'difference',
      },
      {
        id: 'exclusion',
        name: 'Exclusion',
        shortName: 'Excl',
        description: 'Softer editorial inverted blend',
        canvasOp: 'exclusion',
      },
    ],
  },
  {
    label: 'Color',
    modes: [
      {
        id: 'hue',
        name: 'Hue',
        shortName: 'Hue',
        description: 'Applies text hue onto video lighting',
        canvasOp: 'hue',
      },
      {
        id: 'saturation',
        name: 'Saturation',
        shortName: 'Sat',
        description: 'Applies text saturation to video',
        canvasOp: 'saturation',
      },
      {
        id: 'color',
        name: 'Color',
        shortName: 'Color',
        description: 'Colorizes video while keeping luminance',
        canvasOp: 'color',
      },
      {
        id: 'luminosity',
        name: 'Luminosity',
        shortName: 'Luma',
        description: 'Applies brightness while keeping video color',
        canvasOp: 'luminosity',
      },
    ],
  },
]

export const ALL_BLEND_MODES: BlendModeMeta[] = BLEND_MODE_GROUPS.flatMap(
  (g) => g.modes
)

/** Most popular CapCut quick-pick blend presets */
export const QUICK_BLEND_PRESET_IDS: BlendModeId[] = [
  'normal',
  'overlay',
  'screen',
  'multiply',
  'color-burn',
  'soft-light',
  'hard-light',
  'difference',
]

export function getBlendModeMeta(id: BlendModeId | undefined): BlendModeMeta {
  return ALL_BLEND_MODES.find((m) => m.id === id) ?? ALL_BLEND_MODES[0]
}

export function toCanvasCompositeOperation(
  id: BlendModeId | undefined
): GlobalCompositeOperation {
  return getBlendModeMeta(id).canvasOp
}
