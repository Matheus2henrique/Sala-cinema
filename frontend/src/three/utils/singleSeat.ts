import * as THREE from 'three'

/** Nós do arquivo `cinema-seat.glb`. */
const NODE_BODY = 'cinema-seat_body'
const NODE_CUSHION = 'cinema-seat_seat_left'
const NODE_EXTRA = 'cinema-seat_seat_right'

/* O `useGLTF` fica em cache global e o mesmo Object3D pode ser montado mais
   de uma vez (StrictMode, remontagem da sala). Marcar evita refazer o
   recorte no objeto já montado. */
const done = new WeakSet<THREE.Object3D>()

/**
 * O `cinema-seat.glb` não é uma poltrona: é um **módulo de 3 poltronas**
 * (passo 0,56 m, largura 1,774 m) com assentos articulados — no arquivo
 * original a da esquerda e a da direita estão abaixadas e a do meio está
 * levantada.
 *
 * A grade do mapa, porém, tem assentos **individuais** com passo de 0,72 m,
 * então este utilitário isola UMA poltrona em tempo de execução:
 *
 *  - `body` (quadro + encostos + pés) passa por um recorte por triângulo
 *    que remove os pés/braços das poltronas externas, o encosto e o assento
 *    do vizinho e o trilho de base que atravessa a peça;
 *  - `seat_left` é deslocado de −0,56 m para 0 e vira a almofada
 *    central;
 *  - `seat_right` é descartado;
 *  - `seat_middle` é mantido como painel do encosto.
 *
 * As bordas abertas do recorte ficam escondidas sob o apoio de braço
 * compartilhado: a escala em X aplicada na montagem faz os apoios de
 * poltronas vizinhas caírem exatamente no mesmo lugar, como no módulo
 * original de três peças.
 *
 * Idempotente — o retorno é o mesmo grupo recebido.
 */
export function buildSingleSeat(root: THREE.Object3D): THREE.Group {
  if (done.has(root)) return root as THREE.Group
  done.add(root)

  const body = root.getObjectByName(NODE_BODY)
  if (body instanceof THREE.Mesh) cropToSingleSeat(body.geometry)

  root.getObjectByName(NODE_EXTRA)?.removeFromParent()

  const cushion = root.getObjectByName(NODE_CUSHION)
  if (cushion) {
    /* Vem em x = −0,56 (poltrona esquerda do módulo), mas o corpo extraído
       fica centrado em 0 — o recorte é simétrico. `Math.abs` levava a +0,56,
       que é a vaga do vizinho: com a rotação de π da montagem isso virava
       −0,72 m, um passo de poltrona inteiro para a esquerda, e a almofada
       flutuava no buraco ao lado (escada ou poltrona removida) enquanto o
       fim do bloco ficava sem almofada. Atribuir 0 centra na peça e é
       estável para o cache do useGLTF. */
    cushion.position.x = 0
  }

  /* Nada de guardar o material em `userData`: `Object3D.copy()` faz
     `JSON.parse(JSON.stringify(userData))`, o que reduziria o Material a um
     objeto JSON puro — sem `isMaterial`, sem `clone()` — justamente no objeto
     que renderizamos. O material original é capturado pelo `SeatModel` na
     primeira passada, quando o clone ainda o carrega por referência. */
  return root as THREE.Group
}

/**
 * Mantém em `body` somente o terço da poltrona central.
 *
 * Regras por triângulo — as duas primeiras usam o centroide, a última o
 * vértice mais distante da origem:
 *
 *  - `|x| ≤ 0,56`               remove os pés e os apoios de braço das
 *                                poltronas externas (que ficam em ±0,84);
 *  - `y > 0,36 e |x| > 0,29`    remove o encosto e o assento do vizinho,
 *                                que começam em ±0,30;
 *  - `|x| ≤ 0,40`               remove o trilho de base de largura total,
 *                                modelado com triângulos de até 1,69 m.
 */
function cropToSingleSeat(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const index = geometry.index
  if (!position || !index) return

  const pos = position.array
  const idx = index.array
  const keep: number[] = []

  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3
    const b = idx[i + 1] * 3
    const c = idx[i + 2] * 3

    const cx = (pos[a] + pos[b] + pos[c]) / 3
    if (Math.abs(cx) > 0.56) continue

    const cy = (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3
    if (cy > 0.36 && Math.abs(cx) > 0.29) continue

    const vx = Math.max(Math.abs(pos[a]), Math.abs(pos[b]), Math.abs(pos[c]))
    if (vx > 0.4) continue

    keep.push(idx[i], idx[i + 1], idx[i + 2])
  }

  geometry.setIndex(keep)
  /* O bounding sphere ainda cobre o módulo inteiro. Sem recalcular, o
     frustum culling descarta poltronas que deveriam estar visíveis. */
  geometry.computeBoundingSphere()
}
