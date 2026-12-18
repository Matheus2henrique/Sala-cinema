import { MAP_COLUMNS, MAP_CENTER, SPACING } from '../../data/seats'
import type { SeatLayout, SeatLayoutRow } from '../../data/roomLayout'

/**
 * Escada da sala — os espaços (fileira × coluna) que viram degrau subindo a
 * inclinação do piso.
 *
 * Fontes, nesta ordem (ver `getStairColumnsForRow`):
 *
 * 1. **Manual (principal)**: `SeatLayoutRow.stair`, pintado pelo painel
 *    admin no modo "Adicionar escada" — cada célula é independente: pintar
 *    um espaço não mexe no resto da coluna.
 * 2. **Legada**: `SeatLayout.stairColumns`, a versão anterior do botão que
 *    marcava a coluna inteira — layouts já salvos com ela seguem iguais.
 * 3. **Automática (fallback)**: layouts anteriores a ambos continuam com a
 *    regra aprovada — coluna vazia na **maioria** das fileiras de poltrona.
 *    A fileira de corredor horizontal (`row.aisle`) fica fora da conta: ela
 *    é vazia por definição e contaria como "voto" para toda coluna.
 *
 * Ref.: docs/cinevista-inclinacao-piso-implementacao.md (seções 5 e 7).
 */

/** Intervalo fechado de colunas do mapa (`1..MAP_COLUMNS`) que forma um corredor. */
export type AisleRange = { from: number; to: number }

/** Fatia do piso em X: `aisle` = faixa da escada; senão, piso comum. */
export type FloorSegment = { xMin: number; xMax: number; aisle: boolean }

/** Descarta o que não for coluna válida — os campos vêm de JSON salvo. */
function sanitizeColumns(values: number[]): Set<number> {
  const columns = new Set<number>()
  for (const column of values) {
    if (Number.isInteger(column) && column >= 1 && column <= MAP_COLUMNS) {
      columns.add(column)
    }
  }
  return columns
}

/**
 * Colunas de escada de uma fileira com poltronas, pela cadeia de fontes:
 * `row.stair` → `layout.stairColumns` → detecção automática por maioria.
 */
function seatingRowColumns(layout: SeatLayout, rowIndex: number): Set<number> {
  const row = layout.rows[rowIndex]
  if (Array.isArray(row.stair)) return sanitizeColumns(row.stair)
  if (Array.isArray(layout.stairColumns)) return sanitizeColumns(layout.stairColumns)
  return getMajorityEmptyColumns(layout.rows)
}

/**
 * Espaços de escada efetivos de uma fileira.
 *
 * A fileira de corredor horizontal não tem células para pintar, então a
 * passagem atravessa: ela herda a **união** das vizinhas — assim a faixa e o
 * LED do espelho continuam atravessando o corredor, exatamente como na
 * versão em que a escada era uma coluna inteira.
 */
export function getStairColumnsForRow(layout: SeatLayout, rowIndex: number): Set<number> {
  const row = layout.rows[rowIndex]
  if (!row) return new Set<number>()
  if (!row.aisle) return seatingRowColumns(layout, rowIndex)

  const columns = new Set<number>()
  for (const neighborIndex of [rowIndex - 1, rowIndex + 1]) {
    const neighbor = layout.rows[neighborIndex]
    if (!neighbor || neighbor.aisle) continue
    for (const column of seatingRowColumns(layout, neighborIndex)) columns.add(column)
  }
  return columns
}

/**
 * Colunas vazias na maioria das fileiras de poltrona (fonte automática).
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
 * Agrupa as colunas de escada em intervalos contíguos: `{17, 18}` vira
 * `[{ from: 17, to: 18 }]`, porque a faixa da escada tem a largura do
 * bloco de colunas vizinhas, não uma coluna isolada por vez.
 */
export function getAisleRanges(columns: Set<number>): AisleRange[] {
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
 * Divide o vão do piso em X em segmentos alternando piso comum e escada,
 * da esquerda para a direita. `xMin`/`xMax` são os extremos da caixa do
 * piso (`±(halfWidth + 0,5)`); faixas de escada fora do vão são cortadas
 * nas bordas.
 *
 * Chamado **por degrau**: como os espaços são pintados célula a célula,
 * cada fileira tem o seu próprio fatiamento (uma escada pode existir numa
 * fileira e não na vizinha). A altura continua saindo de `getRowHeight`.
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
