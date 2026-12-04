import { getRowZ } from '../three/utils/rowGeometry'

export type SeatKind = 'standard' | 'wheelchair' | 'companion'
export type Seat = {
  id: string
  row: string
  /** Índice da fileira: 0 = fileira A (mais baixa, próxima à tela). */
  rowIndex: number
  number: number
  /** Coluna visual do mapa (1 a 22), incluindo os espaços dos corredores. */
  mapColumn: number
  x: number
  z: number
  category: 'standard' | 'vip'
  kind: SeatKind
  occupied: boolean
}

/** Intervalo fechado de colunas do mapa: cols(4, 15) => [4, 5, ... 15] */
const cols = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => from + i)

/**
 * Layout em grade de 22 colunas, adotado do projeto de referência
 * (`cinevista-arquivos-alterados`): fileiras de larguras diferentes, bloco
 * principal + bloco lateral separados por corredor, e fileiras A e B em bloco
 * único.
 *
 * Ordenado da frente (A, junto à tela) para o fundo (O) — assim `rowIndex`
 * alimenta direto `getRowZ()` e o mapa 2D e a cena 3D compartilham a mesma
 * ordem de fileiras.
 */
export const ROW_LAYOUT: Array<{ row: string; columns: number[] }> = [
  { row: 'A', columns: cols(6, 17) },
  { row: 'B', columns: cols(3, 18) },
  { row: 'C', columns: [...cols(4, 15), 20, 21] },
  { row: 'D', columns: [...cols(1, 14), 20, 21] },
  { row: 'E', columns: [...cols(1, 14), 20, 21] },
  { row: 'F', columns: [...cols(1, 14), 20, 21] },
  { row: 'G', columns: [...cols(1, 14), 20, 21] },
  { row: 'H', columns: [...cols(1, 14), 20, 21] },
  { row: 'I', columns: [...cols(1, 13), 19, 20, 21, 22] },
  { row: 'J', columns: [...cols(1, 14), 19, 20, 21, 22] },
  { row: 'K', columns: [...cols(1, 14), 19, 20, 21, 22] },
  { row: 'L', columns: [...cols(1, 14), 19, 20, 21, 22] },
  { row: 'M', columns: [...cols(1, 14), 19, 20, 21, 22] },
  { row: 'N', columns: [...cols(1, 14), 19, 20, 21, 22] },
  { row: 'O', columns: cols(1, 22) },
]

/** Total de colunas da grade visual. */
export const MAP_COLUMNS = 22
/** Coluna central da grade: coluna 11,5 fica em x = 0. */
const MAP_CENTER = (1 + MAP_COLUMNS) / 2
/** Distância entre poltronas = passo entre colunas do mapa. */
const SPACING = 0.72

export const ROWS = ROW_LAYOUT.map(({ row }) => row)

/** Fileira C: fileira de acessibilidade (cadeirante + acompanhante) */
const C_KINDS: SeatKind[] = [
  'companion', 'wheelchair', 'wheelchair', 'companion', 'companion', 'wheelchair',
  'companion', 'wheelchair', 'companion', 'companion', 'wheelchair', 'wheelchair',
]

const OCCUPIED = new Set([
  'A03', 'A04', 'A09', 'B02', 'B03', 'B10', 'B11', 'C01', 'C05', 'C12',
  'D04', 'D09', 'E02', 'E07', 'E08', 'E13', 'F05', 'F12', 'G01', 'G06', 'G14',
  'H03', 'H10', 'I07', 'I16', 'J02', 'J09', 'J18', 'K05', 'K12', 'L08', 'L17',
  'M03', 'M11', 'N06', 'N15', 'O01', 'O08', 'O19',
])

export const SEATS: Seat[] = ROW_LAYOUT.map(({ row, columns }, rowIndex) => {
  /* A fileira A (rowIndex 0) fica em z negativo, junto à tela: a inversão
     2D↔3D do projeto de referência é corrigida aqui. */
  const z = getRowZ(rowIndex)
  return columns.map((mapColumn, index): Seat => {
    const number = index + 1
    const id = `${row}${String(number).padStart(2, '0')}`
    return {
      id,
      row,
      rowIndex,
      number,
      mapColumn,
      x: (mapColumn - MAP_CENTER) * SPACING,
      z,
      category: row === 'A' ? 'vip' : 'standard',
      kind: row === 'C' && index < C_KINDS.length ? C_KINDS[index] : 'standard',
      occupied: OCCUPIED.has(id),
    }
  })
}).flat()

export const getSeat = (id: string) => SEATS.find(seat => seat.id === id) ?? SEATS[0]
