import { getRowZ } from '../three/utils/rowGeometry'

export type SeatKind = 'standard' | 'wheelchair' | 'companion'
export type Seat = {
  id: string
  row: string
  /** Índice da fileira: 0 = fileira A (mais baixa, próxima à tela). */
  rowIndex: number
  number: number
  /** Coluna visual do mapa (1 a 23), incluindo os espaços dos corredores. */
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
 * Fileira vazia que faz o corredor entre `B` e `C`.
 *
 * Ocupa uma posição em `ROW_LAYOUT` sem gerar poltronas: o mapa 2D desenha a
 * faixa do corredor e o piso 3D ganha um degrau vazio entre os dois blocos,
 * mantendo `rowIndex` (e portanto `getRowZ`) como única fonte de profundidade.
 */
export const AISLE_ROW = ''

/**
 * Layout em grade de 23 colunas — a grade é definida pela fileira `O`, que é
 * a mais longe da tela e ocupa as 23 colunas.
 *
 * Referência de alinhamento: cada fileira começa na coluna da poltrona
 * indicada da fileira `O` (os espaços sem poltrona não contam no total):
 *
 * | Fileiras  | Início (col. de O) | Bloco 1 | Corredor        | Bloco 2 | Total |
 * | --------- | ------------------ | ------- | --------------- | ------- | ----- |
 * | O         | 1                  | 23      | —               | —       | 23    |
 * | N … I     | 2                  | 15      | 2 vazios        | 4       | 19    |
 * | H … D     | 2                  | 15      | 2 vazios        | 2       | 17    |
 * | C         | 3                  | 13      | 1 vazio         | 3 + 2   | 18    |
 * | corredor  | —                  | —       | fileira vazia entre C e B | — | 0   |
 * | B         | 4                  | 16      | —               | —       | 16    |
 * | A         | 5                  | 13      | —               | —       | 13    |
 *
 * A é a mais próxima da tela (o percurso das fileiras termina nela).
 *
 * Ordenado da frente (A, junto à tela) para o fundo (O) — assim `rowIndex`
 * alimenta direto `getRowZ()` e o mapa 2D e a cena 3D compartilham a mesma
 * ordem de fileiras.
 */
export const ROW_LAYOUT: Array<{ row: string; columns: number[] }> = [
  { row: 'A', columns: cols(5, 17) },
  { row: 'B', columns: cols(4, 19) },
  { row: AISLE_ROW, columns: [] },
  { row: 'C', columns: [...cols(3, 15), ...cols(17, 21)] },
  { row: 'D', columns: [...cols(2, 16), ...cols(19, 20)] },
  { row: 'E', columns: [...cols(2, 16), ...cols(19, 20)] },
  { row: 'F', columns: [...cols(2, 16), ...cols(19, 20)] },
  { row: 'G', columns: [...cols(2, 16), ...cols(19, 20)] },
  { row: 'H', columns: [...cols(2, 16), ...cols(19, 20)] },
  { row: 'I', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'J', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'K', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'L', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'M', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'N', columns: [...cols(2, 16), ...cols(19, 22)] },
  { row: 'O', columns: cols(1, 23) },
]

/** Total de colunas da grade visual (largura da fileira O). */
export const MAP_COLUMNS = 23
/** Coluna central da grade: coluna 12 fica em x = 0. */
export const MAP_CENTER = (1 + MAP_COLUMNS) / 2
/** Distância entre poltronas = passo entre colunas do mapa. */
export const SPACING = 0.72

export const ROWS = ROW_LAYOUT.map(({ row }) => row)

/**
 * Fileira C: fileira de acessibilidade (cadeirante + acompanhante).
 * As 18 poltronas da fileira seguem a numeração da esquerda para a direita;
 * as 12 primeiras recebem o tipo de acessibilidade e o resto fica padrão.
 */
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
