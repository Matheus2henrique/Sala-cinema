import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { cinemaConfig } from '../three/config/cinemaConfig'

/**
 * Arandelas de parede (up/down) nas laterais do auditório.
 *
 * A luminária em si é só uma caixa preta rente ao muro — o que "acende" a
 * cena é o **leque**: um plano com um shader que desenha o cone de luz
 * abrindo conforme afasta da fresta, com o núcleo quente perto da fonte e o
 * corpo sumindo na distância. Assim como na foto de referência.
 *
 * O leque é barato de três formas ao mesmo tempo: não é iluminado (é um
 * `ShaderMaterial` com blending aditivo), não projeta sombra e não depende
 * de ângulo — funciona na vista da poltrona e na vista de cima, que enxerga
 * as duas paredes de longe.
 *
 * Posições, cores e o interruptor do derramamento real (`sconce.spill`)
 * moram no `cinemaConfig`; os tamanhos ficam aqui, que é o único consumidor.
 */
const sconce = cinemaConfig.sconce

/* Profundidade do corpo: metade dela separa o centro da caixa do muro. */
const BODY_DEPTH = 0.12
/* Face interna da parede — ela é centrada em ±halfWidth. */
const WALL_FACE_X = cinemaConfig.room.halfWidth - cinemaConfig.room.wallThickness / 2
/* Centro da caixa com o fundo encostado na parede. */
const BODY_X = WALL_FACE_X - BODY_DEPTH / 2
/* Laterais: −1 = parede esquerda, +1 = direita. */
const SIDES = [-1, 1] as const
/* Z de cada luminária — uma fileira por parede, mesma grade nas duas. */
const ZS = Array.from({ length: sconce.count }, (_, i) => sconce.startZ + i * sconce.spacing)

/* Geometrias compartilhadas pelas 12 luminárias (a mesma economia do GEO
   das poltronas): uma caixa arredondada, uma fresta e um plano valem para
   todas. */
const BODY = new RoundedBoxGeometry(0.26, 0.44, BODY_DEPTH, 2, 0.02)
/* Fresta onde a luz "sai": avança 6 mm além da face do corpo para ler como
   uma linha acesa na borda de qualquer ângulo, sem virar um vidro inteiro. */
const SLOT = new THREE.BoxGeometry(0.22, 0.012, 0.09)
/* Leque: 1,6 m de largura × 2,4 m de altura (1,2 m para cada lado do corpo). */
const WASH = new THREE.PlaneGeometry(1.6, 2.4)
/* O plano fica 6 mm à frente da face do muro — longe o bastante para não
   z-fighting (a sala vai até ~35 m de distância na vista de cima). */
const WASH_Z = -(BODY_DEPTH / 2 - 0.006)
/* Onde mora a fresta dentro do corpo: meia-altura (0,22 m) de uma caixa de
   0,44 m. Fração que o shader reserva para trás do corpo. */
const SLOT_Y = 0.22
const WASH_BODY = 0.44 / 2.4
/* Luz real bem à frente do corpo: perto o bastante para acender o muro ao
   redor, longe o bastante (0,39 m) para não dar uma clareada na caixa preta. */
const SPILL_Z = 0.45

const BODY_MAT = new THREE.MeshStandardMaterial({
  color: sconce.bodyColor,
  roughness: 0.45,
  metalness: 0.15,
})
const SLOT_MAT = new THREE.MeshBasicMaterial({ color: sconce.slotColor, toneMapped: false })

/**
 * O leque.
 *
 * `vUv.y` é a distância até a fresta (0 no corpo, 1 no fim do plano) e
 * `vUv.x` é a largura. Três termos se somam antes de virar alfa:
 *
 * - `core`: o cone de bordas retas que abre com a distância — a silhueta
 *   triangular da foto. A penumbra come só os 18% de fora da borda e o
 *   miolo é mais forte que a borda, que é o degradê lateral da foto.
 * - `fade`: some com a distância e morre antes da borda do plano.
 * - `kiss`: o brilho de contato da fresta — forte e curto, é ele que dá a
 *   linha branca quente colada na luminária.
 *
 * Sai por `gl_FragColor` com a cor já em espaço de trabalho (o `THREE.Color`
 * do uniform converte sRGB → linear na criação) e devolve o sRGB pelos
 * chunks padrão do three. `toneMapped: false` mantém o laranja saturado: o
 * ACES lavaria o miolo para amarelo antes da hora — o calor do miolo vem do
 * `kiss`, que empurra a cor para o branco e o valor para acima de 1, e é o
 * aditivo estourando no framebuffer que faz o resto.
 */
const WASH_MAT = new THREE.ShaderMaterial({
  uniforms: {
    uColor: { value: new THREE.Color(sconce.lightColor) },
    uOpacity: { value: sconce.washOpacity },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;

    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;

    varying vec2 vUv;

    /* smoothstep com bordas coincidentes cai em divisão por zero no GLSL;
       clamp na diferença resolve e mantém a curva C1. */
    float fadeStep(float edge0, float edge1, float x) {
      float t = clamp((x - edge0) / max(edge1 - edge0, 1e-5), 0.0, 1.0);
      return t * t * (3.0 - 2.0 * t);
    }

    void main() {
      /* Distância até a fresta: 0 no corpo, 1 no fim do plano (1,2 m). */
      float d = abs(vUv.y - 0.5) * 2.0;
      float along = clamp((d - ${WASH_BODY.toFixed(5)}) / ${1 - WASH_BODY}, 0.0, 1.0);

      /* Cone de bordas retas: nasce já na largura do corpo (a fresta tem a
         largura dele) e abre até ~33° de meia-abertura — a abertura das
         fotos da arandela. "t" percorre o cone do eixo (0) para a borda (1):
         a penumbra come só os 18% de fora e o miolo fica mais forte que a
         borda, que é o degradê lateral da foto. */
      float cone = mix(0.1625, 0.8, along);
      float x = abs(vUv.x - 0.5) * 2.0;
      float t = clamp(x / cone, 0.0, 1.0);
      float core = (1.0 - fadeStep(0.82, 1.0, t)) * mix(1.0, 0.55, t * t);

      /* Escurece com a distância e morre antes da borda do plano. */
      float fade = pow(1.0 - along, 1.35);

      /* Contato: acende forte na fresta e cai rápido, sempre no eixo — a
         largura vai até 0,24 m, um pouco além da caixa de 0,26 m, que é o
         quanto a luz vaza para os lados da abertura na foto. */
      float kiss = (1.0 - fadeStep(0.0, 0.25, along)) * (1.0 - fadeStep(0.0, 0.3, x));

      /* Rampinha de 8 cm: a luz começa rente ao corpo, sem serrilhado onde
         o plano aparece para fora da silhueta da caixa. */
      float start = fadeStep(0.0, 0.08, along);

      float hot = (core * fade + kiss * 0.5) * start;
      float alpha = hot * uOpacity;
      if (alpha < 0.003) discard;

      /* Miolo quente: perto da fresta a cor caminha para o branco e o valor
         passa de 1 — o aditivo estoura no framebuffer e nasce aquele miolo
         quase branco da foto, virando laranja na queda. */
      vec3 rgb = mix(uColor, vec3(1.0), kiss * 0.9) * (1.0 + kiss * 1.5);

      gl_FragColor = vec4(rgb, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  toneMapped: false,
})

/**
 * Uma luminária por ponto de `ZS`, em cada uma das duas paredes.
 *
 * O grupo nasce modelado olhando para +Z — fresta e leque virados para a
 * sala — e `rotation-y = −side·π/2` aponta o fundo do corpo (−Z) para a
 * parede do seu lado. Encostado: `BODY_X` já desconta meia profundidade
 * sobre a face do muro.
 */
export default function WallSconces() {
  return <>
    {SIDES.map(side => ZS.map(z => (
      <group key={`${side}:${z}`} position={[side * BODY_X, sconce.height, z]} rotation-y={-side * Math.PI / 2}>
        {/* Caixa preta — `castShadow` porque o spot da sala chega às laterais */}
        <mesh geometry={BODY} material={BODY_MAT} castShadow />
        {/* Frestas acesas: topo e base, de onde a luz sai */}
        <mesh geometry={SLOT} material={SLOT_MAT} position={[0, SLOT_Y, 0]} />
        <mesh geometry={SLOT} material={SLOT_MAT} position={[0, -SLOT_Y, 0]} />
        {/* O leque no muro, atrás do corpo */}
        <mesh geometry={WASH} material={WASH_MAT} position={[0, 0, WASH_Z]} />
        {sconce.spill && (
          <pointLight
            position={[0, 0, SPILL_Z]}
            intensity={sconce.spillIntensity}
            distance={3.5}
            decay={2}
            color={sconce.lightColor}
          />
        )}
      </group>
    )))}
  </>
}
