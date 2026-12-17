import { MAP_COLUMNS, MAP_CENTER, SPACING } from '../../data/seats'
import type { SeatLayout, SeatLayoutRow } from '../../data/roomLayout'

/**
 * Corredor vertical da sala — a faixa onde faltam poltronas e que vira
 * escada subindo a inclinação do piso.
 *
 * Duas fontes, nesta ordem (ver `getStairColumns`):
 *
 * 1. **Manual (principal)**: `SeatLayout.stairColumns`, pintado pelo painel
 *    admin no modo "Adicionar escada" — o admin decide onde a escada fica.
 * 2. **Automática (fallback)**: layouts antigos, sem o campo, continuam com
 *    a regra aprovada antes — coluna vazia na **maioria** das fileiras de
 *    poltrona. A fileira de corredor horizontal (`row.aisle`) fica fora da
 *    conta: ela é vazia por definição e contaria como "voto" para toda
 *    coluna, enviesando o resultado.
 *
 * Ref.: docs/cinevista-inclinacao-piso-implementacao.md (seções 5 e 7).
 */

/** Intervalo fechado de colunas do mapa (`1..MAP_COLUMNS`) que forma um corredor. */
export type AisleRange = { from: number; to: number }

/** Fatia do piso em X: `aisle` = faixa da escada; senão, piso comum. */
export type FloorSegment = { xMin: number; xMax: number; aisle: boolean }

/**
 * Colunas vazias na maioria das fileiras de poltrona.
 *
 * Só conta fileiras com poltronas de verdade (`!row.aisle`); uma fileira
 * sem nenhuma poltrona não é evidência sobre colunas. "Maioria" é
 * estrita: `faltando * 2 > fileiras` (com empate, a coluna fica de fora).
 * Sem nenhuma fileira de poltrona não há corredor a detectar.
 */
export function getMajorityEmptyColumns(rows: SeatLayoutRow[]): Set<number> {
  const seatingRows = rows.filter((row) => !row.aisle)
  const columns = new Set<number>()
  if (seatingRows.length === 0) return columns

  const missing = new Map<number, number>()
  for (let column = 1; column <= MAP_COLUMNS; column++) missing.set(column, 0)
  for (const row of seatingRows) {
    const used = new Set(row.seats.map((seat) => seat.mapColumn))
    for (let column = 1; column <= MAP_COLUMNS; column++) {
      if (!used.has(column)) missing.set(column, (missing.get(column) ?? 0) + 1)
    }
  }

  const majority = seatingRows.length / 2
  for (const [column, count] of missing) {
    if (count > majority) columns.add(column)
  }
  return columns
}

/**
 * Colunas de escada efetivas do layout.
 *
 * Se o admin já pintou (`stairColumns`), vale a lista manual — valores fora
 * de `1..MAP_COLUMNS` ou não inteiros são descartados, porque o campo vem de
 * JSON salvo. Sem a lista (layout anterior ao botão do admin), cai na
 * detecção automática por maioria.
 */
export function getStairColumns(layout: SeatLayout): Set<number> {
  if (Array.isArray(layout.stairColumns)) {
    const columns = new Set<number>()
    for (const column of layout.stairColumns) {
      if (Number.isInteger(column) && column >= 1 && column <= MAP_COLUMNS) {
        columns.add(column)
      }
    }
    return columns
  }
  return getMajorityEmptyColumns(layout.rows)
}

/**
 * Agrupa as colunas de escada em intervalos contíguos: `{17, 18}` vira
 * `[{ from: 17, to: 18 }]`, porque a faixa da escada tem a largura do
 * bloco de colunas vizinhas, não uma coluna isolada por vez.
 */
export function getAisleRanges(layout: SeatLayout): AisleRange[] {
  const columns = getStairColumns(layout)
  const ranges: AisleRange[] = []
  let current: AisleRange | null = null
  for (let column = 1; column <= MAP_COLUMNS; column++) {
    if (!columns.has(column)) {
      current = null
      continue
    }
    if (current && current.to === column - 1) {
      current.to = column
    } else {
      current = { from: column, to: column }
      ranges.push(current)
    }
  }
  return ranges
}

/**
 * Divide o vão do piso em X em segmentos alternando piso comum e corredor,
 * da esquerda para a direita. `xMin`/`xMax` são os extremos da caixa do
 * piso (`±(halfWidth + 0,5)`); faixas de corredor fora do vão são
 * cortadas nas bordas.
 *
 * A mesma lista de segmentos serve para todos os degraus: o corredor é
 * uma faixa vertical fixa em X que atravessa a sala inteira — daqui saem
 * as caixas do `Floor()`, que mantêm a altura de `getRowHeight`.
 */
export function splitFloorSegments(
  ranges: AisleRange[],
  xMin: number,
  xMax: number,
): FloorSegment[] {
  const segments: FloorSegment[] = []
  let cursor = xMin
  for (const { from, to } of ranges) {
    const start = (from - MAP_CENTER) * SPACING - SPACING / 2
    const end = (to - MAP_CENTER) * SPACING + SPACING / 2
    if (end <= cursor || start >= xMax) continue
    const clippedStart = Math.max(start, cursor)
    const clippedEnd = Math.min(end, xMax)
    if (clippedStart > cursor) segments.push({ xMin: cursor, xMax: clippedStart, aisle: false })
    segments.push({ xMin: clippedStart, xMax: clippedEnd, aisle: true })
    cursor = clippedEnd
  }
  if (cursor < xMax) segments.push({ xMin: cursor, xMax: xMax, aisle: false })
  return segments
}
