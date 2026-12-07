import * as THREE from 'three'
import type { Seat } from '../../data/seats'

/** Estados visuais da poltrona, na mesma prioridade da cadeira procedural. */
export type SeatState = 'occupied' | 'selected' | 'accessible' | 'companion' | 'vip' | 'available'

/** Cores do mapa 2D (Cinemark). 'available' mantém a textura do GLB. */
const STATE_COLOR: Record<Exclude<SeatState, 'available'>, string> = {
  occupied: '#3c3c43',
  selected: '#d8384f',
  accessible: '#2f6fd0',
  companion: '#d9d9de',
  vip: '#a85b38',
}

/** Mesma prioridade da cadeira procedural: ocupado > selecionado > acessível. */
export function seatState(seat: Seat, selected: boolean): SeatState {
  if (seat.occupied) return 'occupied'
  if (selected) return 'selected'
  if (seat.kind === 'wheelchair') return 'accessible'
  if (seat.kind === 'companion') return 'companion'
  if (seat.category === 'vip') return 'vip'
  return 'available'
}

/**
 * Material por estado.
 *
 * No estado padrão devolve o do GLB intacto: a textura de couro vinho (média
 * `#8e4b50`) fica quase igual ao `#8e2435` que a cadeira procedural usava.
 * Nos demais estados desliga só o `map` e aplica a cor exata do mapa 2D —
 * `normalMap` e `roughnessMap` continuam, então o grão do couro permanece
 * visível.
 *
 * Cache compartilhado por estado (5 × 3 materiais no total), nunca por
 * poltrona.
 */
const materialCache = new Map<string, THREE.Material>()

export function seatMaterial(base: THREE.Material, state: SeatState): THREE.Material {
  if (state === 'available') return base
  const key = `${base.uuid}|${state}`
  const cached = materialCache.get(key)
  if (cached) return cached

  const material = base.clone()
  if (material instanceof THREE.MeshStandardMaterial) {
    material.map = null
    material.color.set(STATE_COLOR[state])
    material.needsUpdate = true
  }
  materialCache.set(key, material)
  return material
}
