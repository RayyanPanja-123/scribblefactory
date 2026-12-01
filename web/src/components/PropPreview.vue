<script setup lang="ts">
// A stickman holding one prop, drawn by the render engine's own code (engine/page/stickman.js), so the preview is
// exactly what renders. The upper body only: the canvas is cropped to where hands and props are.
import { onMounted, ref, watch } from 'vue'
// @ts-expect-error plain JS module from the engine, no types
import { BODY_W, CW, drawPropOnly, drawStickman, skeleton } from '../../../engine/page/stickman.js'
// @ts-expect-error plain JS module from the engine, no types
import { setLibrary } from '../../../engine/page/library.js'
import type { CustomProp, Hand } from '../lib/props'

// edit (hand both): two dots on the hands to drag. The main hand moves the whole prop in front of the body (emits
// main: x, y from the middle of the shoulders), the second hand slides along the prop (second: x, y on the prop).
const p = defineProps<{ kind: string; custom: CustomProp[]; hand?: Hand; color?: string; label: string; roomy?: boolean; only?: boolean; edit?: boolean }>()
const emit = defineEmits<{ main: [x: number, y: number]; second: [x: number, y: number]; elbow: [side: 'l' | 'r', x: number, y: number] }>()
const CAN_W = 256, CAN_H = 380 // the canvas size below
const handles = ref<{ a: [number, number]; b: [number, number]; el: [number, number]; er: [number, number]; shoulderY: number; at: [number, number]; angle: number } | null>(null)
const toCanvas = ([x, y]: number[]): [number, number] => [(x - (CW - BODY_W) / 2) * CAN_W / BODY_W, (y - TOP) * CAN_H / H]
let dragging: 'a' | 'b' | 'el' | 'er' | null = null
function drag(e: PointerEvent) {
  if (!dragging || !handles.value) return
  const r = (e.currentTarget as SVGElement).getBoundingClientRect()
  const fx = ((e.clientX - r.left) / r.width * CAN_W) * BODY_W / CAN_W + (CW - BODY_W) / 2, fy = ((e.clientY - r.top) / r.height * CAN_H) * H / CAN_H + TOP
  const h = handles.value, lim = (v: number) => Math.max(-300, Math.min(300, Math.round(v)))
  if (dragging === 'a') return emit('main', lim(fx - CW / 2), lim(fy - h.shoulderY))
  if (dragging === 'el' || dragging === 'er') return emit('elbow', dragging === 'el' ? 'l' : 'r', lim(fx - CW / 2), lim(fy - h.shoulderY))
  const g = p.custom.find((c) => c.id === p.kind)?.grip ?? [0, 0], t = h.angle * Math.PI / 180, dx = fx - h.at[0], dy = fy - h.at[1]
  emit('second', lim(g[0] + dx * Math.cos(t) + dy * Math.sin(t)), lim(g[1] - dx * Math.sin(t) + dy * Math.cos(t)))
}
const grab = (which: 'a' | 'b' | 'el' | 'er', e: PointerEvent) => { dragging = which; (e.currentTarget as Element).setPointerCapture(e.pointerId) }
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
      const k = p.edit && p.hand === 'both' ? skeleton(o) : null
      handles.value = k?.hold2 ? { a: toCanvas(k.hold2.at), b: toCanvas(k.arms[0][2]), el: toCanvas(k.arms[0][1]), er: toCanvas(k.arms[1][1]), shoulderY: k.arms[1][0][1], at: k.hold2.at, angle: k.hold2.angle } : null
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
      <svg v-if="handles" viewBox="0 0 256 380" class="absolute inset-0 size-full touch-none" @pointermove="drag" @pointerup="dragging = null">
        <circle v-for="[c, k, label] in ([[handles.el, 'el', 'Drag the left elbow'], [handles.er, 'er', 'Drag the right elbow']] as const)" :key="k" :cx="c[0]" :cy="c[1]" r="8"
          class="cursor-grab fill-white/60 stroke-ink" stroke-width="3" role="button" :aria-label="label" @pointerdown.prevent="grab(k, $event)" />
        <circle v-for="[c, k, label] in ([[handles.a, 'a', 'Drag the main hand: moves the prop'], [handles.b, 'b', 'Drag the second hand along the prop']] as const)" :key="k" :cx="c[0]" :cy="c[1]" r="11"
          class="cursor-grab fill-white/60 stroke-blue" stroke-width="3" role="button" :aria-label="label" @pointerdown.prevent="grab(k, $event)" />
      </svg>
    </div>
    <p v-if="error" class="absolute inset-x-2 bottom-2 text-xs text-red-ink" role="alert">{{ error }}</p>
  </div>
</template>
