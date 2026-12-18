import { getRowZ } from '../three/utils/rowGeometry'
import { AISLE_ROW, MAP_CENTER, ROW_LAYOUT, SEATS, SPACING, type Seat, type SeatKind } from './seats'

/**
 * Ordem e composição das poltronas de uma sala — o formato que o painel
 * admin edita e envia ao backend (`Room.seatLayout`, JSON no Postgres).
 *
 * A ordem de `rows` é a ordem da frente (tela) para o fundo: `rows[0]` é a
 * fileira mais perto do telão e vira `rowIndex` 0 no mapa 2D e na sala 3D,
 * então reordenar no admin muda a profundidade das poltronas no cliente.
 */
export type SeatLayoutSeat = {
  number: number
  mapColumn: number
  category: 'standard' | 'vip'
  kind: SeatKind
  occupied: boolean
}

export type SeatLayoutRow = {
  label: string
  /** Fileira de corredor: ocupa uma posição na ordem, sem poltronas. */
  aisle: boolean
  seats: SeatLayoutSeat[]
  /**
   * Colunas de escada desta fileira — os espaços que o admin pintou no modo
   * "Adicionar escada". Cada célula é independente: pintar um espaço não
   * muda o resto da coluna. Opcional: fileira ainda não pintada cai nas
   * fontes antigas (ver `getStairColumnsForRow`).
   */
  stair?: number[]
}

export type SeatLayout = {
  rows: SeatLayoutRow[]
  /**
   * @deprecated Versão anterior do botão de escada, que marcava a coluna
   * inteira. Mantida só como fonte para layouts já salvos com ela; novas
   * marcações saem por `SeatLayoutRow.stair` (espaço a espaço).
   */
  stairColumns?: number[]
}

/**
 * Layout padrão derivado do mapa mockado (`ROW_LAYOUT`/`SEATS`): é com ele
 * que uma sala nova nasce no painel admin, antes do admin editar.
 */
export function defaultSeatLayout(): SeatLayout {
  return {
    rows: ROW_LAYOUT.map(({ row }, rowIndex) => ({
      label: row,
      aisle: row === AISLE_ROW,
      seats: SEATS.filter((seat) => seat.rowIndex === rowIndex).map((seat) => ({
        number: seat.number,
        mapColumn: seat.mapColumn,
        category: seat.category,
        kind: seat.kind,
        occupied: seat.occupied,
      })),
    })),
  }
}

/**
 * Converte o layout salvo no backend no `Seat[]` que mapa, cena 3D e
 * resumo usam. `x`/`z` são recalculados aqui: o `rowIndex` (ordem atual)
 * define a profundidade e a coluna define a posição lateral.
 */
export function layoutToSeats(layout: SeatLayout): Seat[] {
  return layout.rows.flatMap((row, rowIndex) => {
    if (row.aisle) return []
    const z = getRowZ(rowIndex)
    return row.seats.map((seat): Seat => ({
      id: `${row.label}${String(seat.number).padStart(2, '0')}`,
      row: row.label,
      rowIndex,
      number: seat.number,
      mapColumn: seat.mapColumn,
      x: (seat.mapColumn - MAP_CENTER) * SPACING,
      z,
      category: seat.category,
      kind: seat.kind,
      occupied: seat.occupied,
    }))
  })
}

/**
 * Renumbera as poltronas de uma fileira (1..n pela ordem das colunas).
 * Chamado pelo painel admin ao acrescentar ou remover poltronas, para os
 * IDs (`A01`, `A02`…) continuarem sequenciais e sem colisão.
 */
export function renumberRow(row: SeatLayoutRow): SeatLayoutRow {
  return {
    ...row,
    seats: [...row.seats]
      .sort((a, b) => a.mapColumn - b.mapColumn)
      .map((seat, index) => ({ ...seat, number: index + 1 })),
  }
}
