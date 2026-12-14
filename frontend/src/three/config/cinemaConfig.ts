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

    /**
     * Vista de cima da sala, exibida ao entrar em "Escolher poltrona" (nenhuma
     * poltrona escolhida): a câmera fica atrás do fundo e bem acima de tudo,
     * olhando para o meio da sala. O enquadramento cabe a tela (z −10,58) e as
     * 15 fileiras (z −4 a +11, com o corredor entre C e B) com margem nas
     * laterais.
     *
     * `overviewTarget` é o ponto de foco — não a tela — para que a sala inteira
     * caia no quadro em vez de só o fundo.
     */
    overviewPosition: { x: 0, y: 15, z: 20 },
    overviewTarget: { x: 0, y: 2, z: -3 },

    /**
     * Giro do olhar (yaw) com uma poltrona escolhida: o usuário arrasta sobre
     * a cena, segura os botões ‹ › ou as setas ←/→ para olhar para os lados.
     * Só há giro — nunca para cima/baixo — e o alvo sempre volta a zero ao
     * soltar: **comportamento elástico**, sem estado persistente. A posição da
     * câmera continua sendo a da poltrona; gira apenas a cabeça.
     */
    look: {
      /** Limite do giro em relação à tela, em graus (±90 = olhando de lado). */
      yawLimitDeg: 90,
      /** Radianos de giro por pixel arrastado (314 px percorrem os 90°). */
      yawPerPixel: 0.005,
      /**
       * Frequência angular ω da **mola criticamente amortecida** do olhar, em
       * rad/s. Com entrada (arrasto/botão/seta) vale `followOmega` — quanto
       * maior, mais colado na mão; sem entrada, `returnOmega` — quanto menor,
       * mais macia a volta para a tela.
       *
       * A mola é integrada pela **solução fechada** a cada frame, então é
       * exata em qualquer taxa de quadros: a velocidade do olhar nunca pula,
       * não há overshoot e o retorno suave começa sem tranco, herdando a
       * velocidade do arrasto.
       */
      followOmega: 60,
      /** Retorno elástico para a tela: 95% do caminho em ~0,78 s. */
      returnOmega: 6,
      /**
       * Velocidade da **varredura** quando a entrada fica mantida — botão ‹ ›
       * ou seta ←/→ segurados —, em rad/s. O alvo anda devagar até o limite
       * (1,0 rad/s = 90° em ~1,6 s) em vez de pular; ao soltar, volta
       * elástico para a origem. O arrasto não usa isto: ele é direto.
       */
      holdRampSpeed: 1.0,
      /** Distância mínima de arrasto para contar como giro e não como clique. */
      dragThresholdPx: 6,
    },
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
    /** Dimensões do plano da tela: compartilhadas pelo telão3D e pelo
        trailer (iframe) para cobrirem exatamente o mesmo retângulo. */
    screenSize: { width: 13.4, height: 5.65 },
    /** Meia-largura útil do piso (as poltronas chegam a ±7,92). */
    halfWidth: 8.6,
    /** Início do piso plano frontal, atrás da tela. */
    frontFloorStartZ: -13,
    /** Fundo da sala, atrás da última fileira. */
    backZ: 13,
  },
} as const
