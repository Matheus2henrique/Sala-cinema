/**
 * Configuração central da sala do CineVista.
 *
 * Todos os valores de inclinação, espaçamento e alturas vivem aqui para que
 * o mapa 2D, as poltronas 3D e a câmera usem a mesma fonte — evitando
 * divergência entre o que o usuário seleciona e o que ele vê na prévia.
 *
 * Ref.: cinevista-inclinacao-piso-implementacao.md (seções 2 e 4).
 */
export const cinemaConfig = {
  floor: {
    /** Ângulo de subida do piso em direção ao fundo, em graus. */
    angleDegrees: 10,
    /** Distância horizontal entre fileiras no eixo Z, em metros. */
    rowSpacing: 1.0,
  },

  viewer: {
    /** Altura dos olhos acima do piso local da fileira, em metros. */
    eyeHeightAboveFloor: 1.15,
  },

  room: {
    /** Primeira fileira, mais próxima da tela. */
    firstRow: 'A',
    /** Posição Z da fileira A (mais baixa, próxima à tela). */
    firstRowZ: -4.0,
    /** Centro da tela: referência da câmera e do cálculo de distância. */
    screenPosition: { x: 0, y: 3.45, z: -10.58 },
    /** Meia-largura útil do piso (as poltronas chegam a ±7,56). */
    halfWidth: 8.6,
    /** Início do piso plano frontal, atrás da tela. */
    frontFloorStartZ: -13,
    /** Fundo da sala, atrás da última fileira. */
    backZ: 13,
  },
} as const
