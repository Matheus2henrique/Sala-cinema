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

  /**
   * Modelo3D das poltronas (`cinema-seat.glb`), que nasceu como um módulo
   * de 3 peças e é recortado para uma poltrona em runtime.
   * Ver `three/utils/singleSeat.ts`.
   */
  seat: {
    /**
     * Escala em X para casar o passo do modelo (0,56 m) com o passo do mapa
     * (0,72 m): 0,72 / 0,56 = 1,2857. É essa escala que faz os apoios de
     * braço de poltronas vizinhas coincidirem, como no módulo original.
     */
    modelScaleX: 1.2857142857142858,
    /**
     * O GLB foi modelado olhando para +Z (encosto em −Z) e a tela fica em
     * −Z: meia volta em Y para as poltronas encararem a tela.
     */
    modelRotationY: Math.PI,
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
