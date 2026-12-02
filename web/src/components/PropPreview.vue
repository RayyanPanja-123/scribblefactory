<script setup lang="ts">
// A stickman holding one prop, drawn by the render engine's own code (engine/page/stickman.js), so the preview is
// exactly what renders. The upper body only: the canvas is cropped to where hands and props are.
import { onMounted, ref, watch } from 'vue'
// @ts-expect-error plain JS module from the engine, no types
import { BODY_W, CW, drawPropOnly, drawStickman } from '../../../engine/page/stickman.js'
// @ts-expect-error plain JS module from the engine, no types
import { setLibrary } from '../../../engine/page/library.js'
import type { CustomProp, Hand } from '../lib/props'

const p = defineProps<{ kind: string; custom: CustomProp[]; hand?: Hand; color?: string; label: string; roomy?: boolean; only?: boolean }>()
const cv = ref<HTMLCanvasElement>()
const error = ref('')
const TOP = 160, H = 760 // crop of the middle BODY_W of the CW x 1024 figure card: head top to just below the hands

function draw() {
  const out = cv.value
  if (!out) return
  const fig = document.createElement('canvas')
  fig.width = CW
  fig.height = 1024
  try {
    setLibrary({ props: p.custom })
    if (p.only) drawPropOnly(fig, { seed: 'preview:prop', kind: p.kind })
    else {
      const o = {
        seed: 'preview:prop', boil: 0, color: p.color ?? '#3a7bd5', eyes: 'dots', expression: 'happy', action: 'idle',
        phase: 0, lid: 0, mouth: 0, breath: 0, facing: 'camera', t: 0, props: [{ kind: p.kind, hand: p.hand ?? 'right' }],
      }
      drawStickman(fig, o)
    }
    error.value = ''
  } catch (e) {
    error.value = (e as Error).message
  }
  const g = out.getContext('2d')!
  g.clearRect(0, 0, out.width, out.height)
  if (p.only) { // the prop alone: crop to its ink and centre it with a margin
    const px = fig.getContext('2d')!.getImageData(0, 0, CW, 1024).data
    let x0 = CW, y0 = 1024, x1 = -1, y1 = -1
    for (let y = 0; y < 1024; y++) for (let x = 0; x < CW; x++) if (px[(y * CW + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (x1 < 0) return
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(out.width * 0.6 / bw, out.height * 0.6 / bh)
    g.drawImage(fig, x0, y0, bw, bh, (out.width - bw * k) / 2, (out.height - bh * k) / 2, bw * k, bh * k)
  } else if (p.roomy) { // the whole figure card, head to feet, with a little air all round
    const sh = 1100, sw = sh * out.width / out.height
    g.drawImage(fig, (CW - sw) / 2, (1024 - sh) / 2, sw, sh, 0, 0, out.width, out.height)
  } else {
    g.drawImage(fig, (CW - BODY_W) / 2, TOP, BODY_W, H, 0, 0, out.width, out.height)
  }
}
onMounted(draw)
watch(() => [p.kind, p.custom, p.hand, p.color], draw, { deep: true })
</script>

<template>
  <div class="drawing relative grid place-items-center overflow-hidden rounded-md">
    <canvas v-if="only" ref="cv" width="256" height="380" role="img" :aria-label="label" class="absolute inset-0 size-full object-contain" />
    <div v-else class="relative h-full max-w-full" style="aspect-ratio: 256 / 380">
      <canvas ref="cv" width="256" height="380" role="img" :aria-label="label" class="size-full" />
    </div>
    <p v-if="error" class="absolute inset-x-2 bottom-2 text-xs text-red-ink" role="alert">{{ error }}</p>
  </div>
</template>
