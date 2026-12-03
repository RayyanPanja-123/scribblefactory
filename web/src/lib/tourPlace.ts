export type Box = { left: number; top: number; width: number; height: number }

/** Where the tour card goes: below the target if it fits, else above, else beside, else centred. Clamped inside the viewport. */
export function placeCard(target: Box | null, card: { width: number; height: number }, vw: number, vh: number, gap = 14, edge = 12): { left: number; top: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi))
  const centred = { left: (vw - card.width) / 2, top: (vh - card.height) / 2 }
  if (!target) return centred
  const cx = clamp(target.left + target.width / 2 - card.width / 2, edge, vw - card.width - edge)
  const cy = clamp(target.top + target.height / 2 - card.height / 2, edge, vh - card.height - edge)
  if (target.top + target.height + gap + card.height + edge <= vh) return { left: cx, top: target.top + target.height + gap }
  if (target.top - gap - card.height >= edge) return { left: cx, top: target.top - gap - card.height }
  if (target.left - gap - card.width >= edge) return { left: target.left - gap - card.width, top: cy }
  if (target.left + target.width + gap + card.width + edge <= vw) return { left: target.left + target.width + gap, top: cy }
  return centred
}
