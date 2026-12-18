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
     * Giro do olhar (yaw). **Só há giro horizontal — nunca para cima/baixo.**
     *
     * - **Com poltrona escolhida**: o usuário arrasta sobre a cena, segura os
     *   botões ‹ › ou as setas ←/→ para olhar para os lados. A posição da
     *   câmera continua sendo a da poltrona; gira apenas a cabeça. O alvo
     *   sempre volta a zero ao soltar: **comportamento elástico**, sem estado
     *   persistente.
     * - **Na vista de cima** (nenhuma poltrona escolhida): o mesmo yaw vira
     *   uma **órbita** — a câmera circula em torno do centro da sala na mesma
     *   altura e na mesma inclinação, até as poltronas de frente. Ao soltar:
     *   chegou a `overviewYawLimitDeg` → aquilo vira a nova **base** (fica
     *   parada lá); chegou a menos → volta elástico para a base atual. Só
     *   isso: dá para girar, mas nunca olhar para baixo ou para outro ângulo.
     */
    look: {
      /** Limite do giro com poltrona escolhida, em graus (±90 = olhando de lado). */
      yawLimitDeg: 90,
      /** Radianos de giro por pixel arrastado com poltrona (314 px = 90°). */
      yawPerPixel: 0.005,
      /**
       * Limite da **órbita** na vista de cima, em graus. 180° = meia volta:
       * a câmera passa para o lado da tela e vê as poltronas de frente — é o
       * fim do alcance e, ao ser alcançado, vira a nova base do giro.
       */
      overviewYawLimitDeg: 180,
      /**
       * Radianos por pixel na vista de cima — **dobro** da sensibilidade da
       * poltrona (314 px percorrem os 180°), porque o caminho é o dobro.
       */
      overviewYawPerPixel: 0.01,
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
       * elástico para a origem (poltrona) ou para a base atual (vista de
       * cima). O arrasto não usa isto: ele é direto.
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
    /**
     * Espessura das paredes laterais. Elas são centradas em ±halfWidth, então
     * a face que a sala enxerga fica em halfWidth − espessura/2 (±8,51 m) —
     * é aí que as arandelas encostam.
     */
    wallThickness: 0.18,
    /** Início do piso plano frontal, atrás da tela. */
    frontFloorStartZ: -13,
    /** Fundo da sala, atrás da última fileira. */
    backZ: 13,
  },

  /**
   * Arandelas de parede (up/down) das laterais do auditório: corpo preto
   * rente ao muro e luz laranjada saindo das frestas de topo e base, como na
   * foto de referência. Montadas por `components/WallSconces.tsx`.
   *
   * Só posições e cores moram aqui (regra do cabeçalho do arquivo); tamanhos
   * de caixa e o shader do leque ficam no componente, único consumidor.
   */
  sconce: {
    /** Altura do centro da luminária acima do piso, em metros. Acima do olhar
     *  da última fileira (3,62 m) e abaixo do topo da parede (6 m). */
    height: 4.2,
    /** Z da primeira luminária de cada parede — a parede vai de −13,5 a 12,5. */
    startZ: -11.5,
    /** Luminárias por parede (a outra fileira é o espelho em X). */
    count: 6,
    /** Distância entre luminárias ao longo do Z, em metros. */
    spacing: 4.3,
    /** Opacidade máxima do leque de luz no muro (0 a 1). */
    washOpacity: 0.7,
    /**
     * Uma `pointLight` por luminária: o derramamento de verdade sobre o muro,
     * o vão entre poltronas e as poltronas vizinhas. Cada luz entra no shader
     * de **todos** os materiais da sala — 12 não são de graça —, então este é
     * o desligador se o FPS não acompanhar (o leque continua acendendo).
     */
    spill: true,
    /** Intensidade dessa luz em candelas (three físico: cai com a distância²). */
    spillIntensity: 1.2,
    /** Corpo da caixa: preto quase absoluto, para continuar preto sob o
     *  ambientLight de 0,7 da sala. */
    bodyColor: '#0a0a0c',
    /** Cor do leque de luz — o laranjado da foto. */
    lightColor: '#ff8a3d',
    /** Cor das frestas acesas: mais quente e mais clara que o leque. */
    slotColor: '#ffb066',
  },
} as const
