import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, useGLTF } from '@react-three/drei'
import { Component, Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Volume2, VolumeX } from 'lucide-react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import ScreenTrailer from '../components/ScreenTrailer'
import WallSconces from '../components/WallSconces'
import { type Seat } from '../data/seats'
import { useCinemaStore } from '../store/useCinemaStore'
import { cinemaConfig } from '../three/config/cinemaConfig'
import { buildSingleSeat } from '../three/utils/singleSeat'
import { seatMaterial, seatState, type SeatState } from '../three/utils/seatMaterial'
import {
  getRowBackZ,
  getRowHeight,
  getRowZ,
  getSeatPosition,
  getViewerCameraPosition,
} from '../three/utils/rowGeometry'
import { getAisleRanges, getStairColumnsForRow, splitFloorSegments } from '../three/utils/aisleGeometry'
import { WORLD_UP, getOrbitPosition, overviewDragGoal, overviewReleaseGoal } from '../three/utils/lookOrbit'

/* Geometrias compartilhadas por todas as poltronas (evita criar 269x a mesma forma) */
const GEO = {
  cushion: new RoundedBoxGeometry(0.62, 0.16, 0.62, 2, 0.05),
  back: new RoundedBoxGeometry(0.62, 0.56, 0.16, 2, 0.05),
  head: new RoundedBoxGeometry(0.44, 0.16, 0.14, 2, 0.04),
  arm: new RoundedBoxGeometry(0.1, 0.12, 0.52, 2, 0.04),
  leg: new THREE.CylinderGeometry(0.045, 0.055, 0.34, 10),
  cup: new THREE.CylinderGeometry(0.05, 0.045, 0.03, 12),
}
const DARK_MAT = new THREE.MeshStandardMaterial({ color: '#25252c', roughness: 0.65 })
const METAL_MAT = new THREE.MeshStandardMaterial({ color: '#5f6069', roughness: 0.4, metalness: 0.55 })
const bodyCache = new Map<string, THREE.MeshStandardMaterial>()
const bodyMat = (color: string) => {
  let m = bodyCache.get(color)
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.04 }); bodyCache.set(color, m) }
  return m
}

/**
 * Estado do gesto sobre a cena:
 *
 * - `moved`: o ponteiro percorreu mais que o limiar — foi **arrasto** para
 *   girar o olhar, não um clique. O R3F dispara o `onClick` das poltronas a
 *   partir do `click` do DOM, que o navegador emite mesmo depois de um
 *   arrasto; sem esta bandeira, girar a vista também selecionaria a poltrona
 *   por baixo do ponteiro. Zerada em cada `pointerdown`.
 * - `dragging`: há um arrasto em curso neste momento — é o que impede a
 *   varredura dos botões de brigar com a mão durante o arrasto.
 */
const lookGesture = { moved: false, dragging: false }

/**
 * Convenção do sinal do yaw — **positivo = olhar para a esquerda**.
 *
 * O olhar parte da poltrona em direção à tela, que está em `z` negativo, e a
 * rotação em torno de `+Y` é antihorária vista de cima: um yaw positivo leva
 * a direção de `−z` para `−x`, que é a esquerda de quem está sentado. É essa
 * convenção que os botões ‹ › e as setas ←/→ respeitam.
 */
const LOOK_LEFT = 1
const LOOK_RIGHT = -1

/**
 * Entrada **mantida** (botão ‹ › ou seta ←/→ segurados): o sinal do yaw a
 * varrer (`LOOK_LEFT`/`LOOK_RIGHT`).
 *
 * Enquanto for diferente de zero, o `CameraRig` *rampa* o alvo devagar até o
 * limite; ao soltar, `releaseHold()` devolve o alvo a zero e a mola faz o
 * retorno elástico suave. Módulo-level de propósito: é estado de entrada de
 * um frame, não de renderização — ninguém precisa re-renderizar por causa
 * dele.
 */
const lookHold = { dir: 0 }

/** Segura a entrada mantida no sinal de yaw `dir`. */
const pressHold = (dir: number) => {
  lookHold.dir = dir
}

/** Alcance da órbita na vista de cima (180° = meia volta até as poltronas de frente). */
const OVERVIEW_LIMIT = THREE.MathUtils.degToRad(cinemaConfig.viewer.look.overviewYawLimitDeg)

/**
 * Base da órbita na **vista de cima** (nenhuma poltrona escolhida), em
 * radianos: o estado em que o giro *descansa*.
 *
 * Começa em 0 (vista inicial de atrás da sala). Quando o arrasto ou a
 * varredura chega a uma ponta do alcance — meia volta a partir da base —,
 * aquela ponta vira a nova base: é o "chegou a 180°, fica como base".
 * Chegou a menos, a mola devolve para a base atual. Módulo-level, como
 * `lookHold`: é estado de entrada, não de renderização. É um ângulo
 * **contínuo** sem normalização de propósito (ver `overviewReleaseGoal`).
 */
const overviewBase = { yaw: 0 }

/**
 * Solta a entrada mantida e decide para onde o alvo vai — o resto é com a mola.
 *
 * - **Com poltrona**: sempre volta para zero (olhar de frente para a tela —
 *   comportamento elástico, sem estado persistente).
 * - **Vista de cima**: se o alvo parou numa ponta do alcance, aquilo vira a
 *   nova base (fica parado lá); senão, volta elástico para a base atual.
 */
const releaseHold = () => {
  lookHold.dir = 0
  const store = useCinemaStore.getState()
  if (store.selected) {
    store.setLookYaw(0)
    return
  }
  const released = overviewReleaseGoal(store.lookYaw, overviewBase.yaw, OVERVIEW_LIMIT)
  overviewBase.yaw = released.baseYaw
  store.setLookYaw(released.goal)
}

/* Poltrona moderna voltada para a tela (-z): estofado, encosto com encosto de cabeça, braços e porta-copo */
function Chair({ x, y, z, id, selected, occupied, vip, kind }: {x:number;y:number;z:number;id:string;selected:boolean;occupied:boolean;vip:boolean;kind:string}) {
  const setSelected = useCinemaStore(s => s.setSelected)
  const color = occupied ? '#3c3c43' : selected ? '#d8384f' : kind === 'wheelchair' ? '#2f6fd0' : kind === 'companion' ? '#d9d9de' : vip ? '#a85b38' : '#8e2435'
  const body = bodyMat(color)
  /* O grupo inteiro acompanha a elevação da fileira (plano: seção 6) */
  return <group position={[x,y,z]} onClick={(e) => { e.stopPropagation(); if (lookGesture.moved) return; setSelected(id) }}>
    <mesh geometry={GEO.leg} material={METAL_MAT} position={[-0.24,0.17,0.02]} />
    <mesh geometry={GEO.leg} material={METAL_MAT} position={[0.24,0.17,0.02]} />
    <mesh geometry={GEO.cushion} material={body} position={[0,0.42,-0.1]} castShadow />
    <mesh geometry={GEO.back} material={body} position={[0,0.76,0.2]} rotation={[0.12,0,0]} castShadow />
    <mesh geometry={GEO.head} material={body} position={[0,1,0.24]} rotation={[0.12,0,0]} />
    {[-0.35,0.35].map(sx => <group key={sx}>
      <mesh geometry={GEO.arm} material={DARK_MAT} position={[sx,0.56,-0.06]} />
      <mesh geometry={GEO.cup} material={DARK_MAT} position={[sx,0.63,0.12]} />
    </group>)}
  </group>
}

/* O modelo começa a baixar assim que este módulo carrega — o App importa
   CinemaScene estaticamente —, para que a sala não fique sem poltronas
   enquanto o usuário escolhe o filme. */
useGLTF.preload(`${import.meta.env.BASE_URL}cinema-seat.glb`)

/**
 * Uma poltrona do modelo GLB na posição da grade.
 *
 * `rotation-y` e `scale-x` moram no mesmo grupo: a meia volta vira a peça
 * para a tela (o GLB olha para +Z) e a escala em X compensa a diferença de
 * passo entre o módulo (0,56 m) e o mapa (0,72 m). Ambas têm determinante
 * positivo, então a ordem não inverte o sentido das faces.
 */
function SeatModel({ seat, state, template }: { seat: Seat; state: SeatState; template: THREE.Group }) {
  const setSelected = useCinemaStore(s => s.setSelected)
  const position = getSeatPosition(seat)

  /* Um Object3D por poltrona (transformação própria). Geometria e texturas
     continuam compartilhadas com o template. */
  const object = useMemo(() => template.clone(), [template])

  /* Material original de cada malha, capturado na primeira passada — quando
     o clone ainda carrega o do template (`Mesh.copy` copia `material` por
     referência). Em `userData` não funciona: o clone reescreve userData via
     JSON e o Material viraria um objeto puro. */
  const bases = useMemo(() => new WeakMap<THREE.Mesh, THREE.Material>(), [object])

  /* Troca de material antes da pintura: nenhum frame com a cor errada. */
  useLayoutEffect(() => {
    object.traverse(child => {
      if (!(child instanceof THREE.Mesh)) return
      if (Array.isArray(child.material)) return
      /* Na primeira passada o clone ainda carrega o material do template. */
      const current = child.material as THREE.Material
      let base = bases.get(child)
      if (!base) {
        base = current
        bases.set(child, base)
      }
      child.material = seatMaterial(base, state)
    })
  }, [object, bases, state])

  return (
    <group
      position={[position.x, position.y, position.z]}
      rotation-y={cinemaConfig.seat.modelRotationY}
      scale-x={cinemaConfig.seat.modelScaleX}
      onClick={(e) => { e.stopPropagation(); if (lookGesture.moved) return; setSelected(seat.id) }}
    >
      <primitive object={object} />
    </group>
  )
}

/** Carrega o GLB, recorta uma poltrona e monta a grade da sala ativa. */
function ModelSeats() {
  const selected = useCinemaStore(s => s.selected)
  const seats = useCinemaStore(s => s.seats)
  const gltf = useGLTF(`${import.meta.env.BASE_URL}cinema-seat.glb`)
  const template = useMemo(() => buildSingleSeat(gltf.scene), [gltf])

  return <>
    {seats.map(seat => (
      <SeatModel
        key={seat.id}
        seat={seat}
        state={seatState(seat, selected === seat.id)}
        template={template}
      />
    ))}
  </>
}

/** Cadeira procedural: fica no lugar só se o GLB não carregar. */
function ProceduralSeats() {
  const selected = useCinemaStore(s => s.selected)
  const seats = useCinemaStore(s => s.seats)
  return <>
    {seats.map(seat => {
      const position = getSeatPosition(seat)
      return (
        <Chair
          key={seat.id}
          id={seat.id}
          x={position.x}
          y={position.y}
          z={position.z}
          selected={selected === seat.id}
          occupied={seat.occupied}
          vip={seat.category === 'vip'}
          kind={seat.kind}
        />
      )
    })}
  </>
}

/** Se o modelo falhar (ex.: 404 no GitHub Pages), a sala não pode ficar vazia. */
class ModelFallback extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

function CameraRig() {
  const selected = useCinemaStore(s => s.selected)
  const seats = useCinemaStore(s => s.seats)
  const { camera } = useThree()
  const target = useMemo(() => new THREE.Vector3(), [])
  const desired = useMemo(() => new THREE.Vector3(), [])
  const lookPoint = useMemo(() => new THREE.Vector3(), [])
  const dir = useMemo(() => new THREE.Vector3(), [])
  /* Ancoragem da posição: o ponto do qual a câmera parte — os olhos da
     poltrona ou o centro de órbita da vista de cima. Ela **interpola** com a
     exponencial suave (a troca de cena), e a órbita é aplicada **em cima**
     dela: assim a mola do yaw comanda a posição sem nenhum lerp extra —
     colada no dedo na vista de cima —, e a troca poltrona ↔ vista de cima
     continua amortecida como sempre. */
  const anchor = useMemo(() => {
    const { overviewPosition } = cinemaConfig.viewer
    return new THREE.Vector3(overviewPosition.x, overviewPosition.y, overviewPosition.z)
  }, [])
  const anchorGoal = useMemo(() => new THREE.Vector3(), [])
  /* Estado do giro do olhar: posição (rad) e velocidade (rad/s). Os dois
     formam o estado de uma mola criticamente amortecida — a velocidade é o
     que torna o retorno suave. O alvo mora no store e é lido a cada frame
     com `getState()`: o arrasto o muda dezenas de vezes por segundo e não
     precisa re-renderizar ninguém. */
  const yaw = useRef(0)
  const yawVel = useRef(0)

  useFrame((_, delta) => {
    const look = cinemaConfig.viewer.look
    const seat = selected ? seats.find(s => s.id === selected) : null
    const { overviewPosition, overviewTarget } = cinemaConfig.viewer

    /* Alcance do giro. Com poltrona: ±90° em torno do zero — a cabeça só
       olha para os lados e sempre volta a olhar a tela. Na vista de cima:
       meia volta a partir da **base atual** (`baseYaw`) — as duas pontas do
       alcance são a mesma visão oposta da sala (de costas ↔ de frente), e é
       o `clamp` na ponta que sinaliza "chegou ao fim, isto vira base". */
    const limit = seat ? THREE.MathUtils.degToRad(look.yawLimitDeg) : OVERVIEW_LIMIT
    const baseYaw = seat ? 0 : overviewBase.yaw
    const lo = seat ? -limit : baseYaw - limit
    const hi = seat ? limit : baseYaw + limit

    /* Entrada mantida (botão ‹ › ou seta segurada): o alvo anda **devagar**
       até o fim do alcance em vez de pular — é a varredura suave. Chegou no
       fim, fica parado lá enquanto segurarem. Enquanto houver arrasto em
       curso na cena, a mão manda e a varredura não mexe. */
    if (lookHold.dir !== 0 && !lookGesture.dragging) {
      const store = useCinemaStore.getState()
      const swept = THREE.MathUtils.clamp(
        store.lookYaw + lookHold.dir * look.holdRampSpeed * delta,
        lo,
        hi,
      )
      if (swept !== store.lookYaw) store.setLookYaw(swept)
    }
    const goal = THREE.MathUtils.clamp(useCinemaStore.getState().lookYaw, lo, hi)
    /* Olhar em mola criticamente amortecida, integrada pela **solução
       fechada** de `e'' + 2ωe' + ω²e = 0` (exata em qualquer `delta`, sem
       depender da taxa de quadros):

         e(t)  = (e₀ + (v₀ + ωe₀)t) · e^(−ωt)
         e'(t) = (v₀ − ω(v₀ + ωe₀)t) · e^(−ωt)

       O que isso garante na prática: a velocidade do olhar **nunca pula**.
       Ao soltar, o retorno herda a velocidade do arrasto, acelera devagar,
       pousa sem overshoot e chega exatamente à meta — o zero da poltrona ou
       a base da vista de cima —, sem tranco e sem calda lenta. Com entrada
       (arrasto/botão/seta), ω maior deixa o olhar colado na mão; sem
       entrada, ω menor abre a volta para a meta. */
    const inputActive = lookGesture.dragging || lookHold.dir !== 0
    const omega = inputActive ? look.followOmega : look.returnOmega
    const x0 = yaw.current - goal
    const v0 = yawVel.current
    const decay = Math.exp(-omega * delta)
    yaw.current = goal + (x0 + (v0 + omega * x0) * delta) * decay
    yawVel.current = (v0 - (v0 + omega * x0) * omega * delta) * decay
    /* Pousou: zera para não ficar carregando valores infinitesimais. Os
       limiares são invisíveis (0,06° e 0,6°/s), mas evitam a calda lenta da
       exponencial antiga — o olhar chega de fato à meta (o zero da poltrona
       ou a base atual da vista de cima). */
    if (Math.abs(yaw.current - goal) < 1e-3 && Math.abs(yawVel.current) < 1e-2) {
      yaw.current = goal
      yawVel.current = 0
    }

    /* Ancoragem da posição: olhos da poltrona ou o centro de órbita da vista
       de cima — interpolada com a exponencial suave (~750 ms para 95%), que
       é o que amortiza a troca de uma cena na outra, sem saltos. */
    const ease = 1 - Math.exp(-delta * 4)
    if (seat) {
      /* Olhos na altura da fileira + altura dos olhos: interpola X, Y e Z (seção 10) */
      const eye = getViewerCameraPosition(seat)
      anchorGoal.set(eye.x, eye.y, eye.z)
      target.set(
        cinemaConfig.room.screenPosition.x,
        cinemaConfig.room.screenPosition.y,
        cinemaConfig.room.screenPosition.z,
      )
    } else {
      /* Nenhuma poltrona escolhida: vista de cima da sala inteira — poltronas
         e tela no mesmo quadro. Foco no meio da sala, não na tela, senão as
         fileiras do fundo sairiam para fora do enquadramento. */
      anchorGoal.set(overviewPosition.x, overviewPosition.y, overviewPosition.z)
      target.set(overviewTarget.x, overviewTarget.y, overviewTarget.z)
    }
    anchor.lerp(anchorGoal, ease)

    if (seat) {
      /* Com poltrona a posição é fixa (a cabeça gira sozinha): direção
         absoluta da câmera até o alvo, girada em torno do eixo vertical pelo
         yaw. Partir da posição **real** — em vez de um ponto "à frente"
         derivado do quaterrnion, como antes — evita deriva acumulada: a
         câmera sempre aponta para o alvo de onde ela está. */
      desired.copy(anchor)
      camera.position.copy(desired)
      dir.subVectors(target, camera.position).applyAxisAngle(WORLD_UP, yaw.current)
      lookPoint.copy(camera.position).add(dir)
      camera.lookAt(lookPoint)
    } else {
      /* Vista de cima: a ancoragem **girada** em torno do foco pelo yaw — a
         órbita. A altura (e com ela a inclinação) nunca muda: o usuário gira
         a sala na horizontal, mas não existe alavanca para olhar para baixo
         ou para cima. Com a âncora já amortecida, copiar a meta é seguro e
         deixa a sala colada no dedo — sem o atraso de um lerp extra. */
      getOrbitPosition(desired, anchor, target, yaw.current)
      camera.position.copy(desired)
      camera.lookAt(target)
    }
  })
  return null
}

/**
 * Entrada do giro do olhar pela cena: **arrasto horizontal** (mouse ou toque)
 * e **setas ←/→** do teclado. Os botões ‹ › moram fora do `Canvas`
 * (`LookButtons`), mas escrevem no mesmo alvo do store.
 *
 * Vale nos dois estados da cena:
 *
 * - **Com poltrona**: o arrasto gira a cabeça (±90°) e soltar devolve para
 *   a tela — tudo elástico, sem base.
 * - **Vista de cima**: o arrasto **orbita** a sala até as poltronas de
 *   frente, com a regra de base de `releaseHold` (chegou ao fim da meia
 *   volta → lá fica; menos → volta elástico para a base). O clique de
 *   seleção continua livre: passou de `dragThresholdPx` virou arrasto e a
 *   bandeira `lookGesture.moved` segura o `onClick` da poltrona.
 */
function LookInput() {
  const { gl } = useThree()
  const selected = useCinemaStore(s => s.selected)

  /* Arrasto sobre o canvas: o deslocamento horizontal vira alvo de yaw.
     `setPointerCapture` garante que o movimento continue chegando quando o
     ponteiro sai do canvas (arrasto longo). */
  useEffect(() => {
    const el = gl.domElement
    const { yawPerPixel, overviewYawPerPixel, dragThresholdPx, yawLimitDeg } = cinemaConfig.viewer.look
    const seatLimit = THREE.MathUtils.degToRad(yawLimitDeg)
    let pointerId: number | null = null
    let startX = 0
    let startY = 0

    const setYaw = (v: number) => useCinemaStore.getState().setLookYaw(v)

    const onDown = (e: PointerEvent) => {
      /* Zera sempre — inclusive na vista de cima: a bandeira é do *último*
         gesto e um arrasto antigo não pode engolir o clique seguinte. */
      lookGesture.moved = false
      if (e.pointerType === 'mouse' && e.button !== 0) return
      pointerId = e.pointerId
      startX = e.clientX
      startY = e.clientY
      lookGesture.dragging = true
      el.setPointerCapture(e.pointerId)
    }

    const onMove = (e: PointerEvent) => {
      if (pointerId !== e.pointerId) return
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (!lookGesture.moved && Math.hypot(dx, dy) < dragThresholdPx) return
      /* Ultrapassou o limiar: passou a ser arrasto, não clique. O deslocamento
         vertical é ignorado — não há olhar para cima/baixo —, mas também conta
         aqui para não virar clique acidental ao arrastar para baixo. */
      lookGesture.moved = true
      const store = useCinemaStore.getState()
      setYaw(
        store.selected
          /* Poltrona: alvo absoluto em torno do zero (a cabeça só olha
             para os lados). */
          ? THREE.MathUtils.clamp(dx * yawPerPixel, -seatLimit, seatLimit)
          /* Vista de cima: alvo **relativo à base** — sem isso, arrastar a
             partir da base 180° pulava o alvo para perto de zero. */
          : overviewDragGoal(overviewBase.yaw, dx, overviewYawPerPixel, OVERVIEW_LIMIT),
      )
    }

    const onUp = (e: PointerEvent) => {
      if (pointerId !== e.pointerId) return
      pointerId = null
      lookGesture.dragging = false
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId)
      /* Elástico com regra: poltrona volta para a tela; na vista de cima,
         chegou ao fim da meia volta → aquilo vira base; menos → volta para
         a base atual. O resto é com a mola. */
      releaseHold()
    }

    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, [gl])

  /* Teclado, toque e reset ao trocar de poltrona. */
  useEffect(() => {
    /* Entrou (ou reentrou) na vista de cima: a base da órbita volta ao
       estado inicial — a sessão não guarda a meia volta anterior. Depois
       solta a entrada mantida: na vista de cima o alvo pousa na base (zero);
       com poltrona, a mola faz o retorno suave até a tela. */
    if (!useCinemaStore.getState().selected) overviewBase.yaw = 0
    releaseHold()
    /* Com a cena montada o toque gira em vez de rolar a página — na vista
       de cima, o arrasto de toque orbita a sala; para rolar, arraste pelas
       demais áreas (legenda, mapa, métricas). */
    gl.domElement.style.touchAction = 'none'

    const pressed = new Set<string>()
    const isArrow = (key: string) => key === 'ArrowLeft' || key === 'ArrowRight'
    /* Segurar a seta varre devagar até o fim do alcance (a mesma varredura
       dos botões ‹ ›); soltar aciona a regra de `releaseHold` — poltrona:
       volta para a origem; vista de cima: trava na ponta ou volta para a
       base. Setas opostas se anulam. */
    const sync = () => {
      const dir =
        pressed.has('ArrowLeft') === pressed.has('ArrowRight')
          ? 0
          : pressed.has('ArrowLeft') ? LOOK_LEFT : LOOK_RIGHT
      if (dir === 0) releaseHold()
      else pressHold(dir)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isArrow(e.key)) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input,textarea,select,[contenteditable]')) return
      e.preventDefault()
      pressed.add(e.key)
      sync()
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (!isArrow(e.key)) return
      pressed.delete(e.key)
      sync()
    }

    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      gl.domElement.style.touchAction = ''
      releaseHold()
    }
  }, [gl, selected])

  return null
}

/**
 * Botões ‹ › do canto da prévia: o mesmo giro do arrasto, para quem não quer
 * (ou não consegue) arrastar sobre a cena. Funcionam **nos dois estados**:
 * com poltrona, viram a cabeça; na vista de cima, orbitam a sala.
 *
 * Segurar **não pula** para o fim do alcance: o alvo é rampado devagar
 * (`holdRampSpeed`, no `CameraRig`) até chegar ao fim do lado, e fica parado
 * lá. Soltar aciona a mesma regra de `releaseHold` — poltrona: volta
 * elástica até a tela; vista de cima: chegou ao fim da meia volta → aquilo
 * vira base, menos → volta elástica para a base atual. É o mesmo caminho
 * das setas ←/→.
 *
 * O terceiro botão é o **som do telão**: ele só escreve `soundOn` na store e
 * o `ScreenTrailer` é quem manda o comando — pela IFrame API se o player
 * comandável está no ar, ou por `postMessage` no iframe de fallback. É na
 * mesma tarefa do clique, que é o que o navegador exige para liberar áudio.
 * Sempre clicável (o telão tem vídeo desde o primeiro frame) e **não**
 * depende de poltrona escolhida: o telão toca também na vista de cima.
 */
function LookButtons() {
  const soundOn = useCinemaStore(s => s.soundOn)
  const setSoundOn = useCinemaStore(s => s.setSoundOn)

  const hold = (dir: number) => ({
    onPointerDown: () => pressHold(dir),
    onPointerUp: releaseHold,
    onPointerLeave: releaseHold,
    onPointerCancel: releaseHold,
    /* Ativação por teclado no botão focado (Enter/espaço) varre igual. */
    onKeyDown: (e: ReactKeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      pressHold(dir)
    },
    onKeyUp: (e: ReactKeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      releaseHold()
    },
  })

  return (
    <div className="look-controls">
      <button
        type="button"
        className="look-btn"
        aria-label="Olhar para a esquerda"
        title="Olhar para a esquerda (←)"
        {...hold(LOOK_LEFT)}
      >
        <ChevronLeft size={17} />
      </button>
      <button
        type="button"
        className="look-btn"
        aria-label="Olhar para a direita"
        title="Olhar para a direita (→)"
        {...hold(LOOK_RIGHT)}
      >
        <ChevronRight size={17} />
      </button>

      <span className="look-sep" aria-hidden="true" />

      <button
        type="button"
        className={`look-btn sound${soundOn ? ' on' : ''}`}
        aria-pressed={soundOn}
        aria-label={soundOn ? 'Desligar o som do trailer' : 'Ligar o som do trailer'}
        title={soundOn ? 'Desligar o som do trailer' : 'Ligar o som do trailer'}
        onClick={() => setSoundOn(!soundOn)}
      >
        {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
    </div>
  )
}

/**
 * Materiais do piso, compartilhados por todas as caixas (mesma regra de
 * `GEO`/`DARK_MAT` lá em cima — não um material por degrau).
 *
 * `STAIR_MAT` é o carpete da faixa do corredor: mais claro que o piso
 * `#171920` para a escada ler de longe, sem sair da paleta fria da sala.
 */
const FLOOR_MAT = new THREE.MeshStandardMaterial({ color: '#171920', roughness: 0.95 })
const STAIR_MAT = new THREE.MeshStandardMaterial({ color: '#242833', roughness: 1 })
const NOSING_MAT = new THREE.MeshStandardMaterial({ color: '#c9cede', roughness: 0.5 })
const RISER_LED_MAT = new THREE.MeshStandardMaterial({
  color: '#1a1206',
  emissive: '#ff8a3d',
  emissiveIntensity: 2.2,
  roughness: 0.6,
})

/**
 * Piso em plataformas por fileira (Estratégia B do plano, seção 7):
 * piso frontal plano, um degrau por fileira e patamar do fundo.
 * A altura vem sempre de getRowHeight — mesma regra das poltronas e da câmera.
 *
 * Cada degrau é fatiado em X (`aisleGeometry`) nos espaços de escada da
 * SUA fileira — a escada é pintada célula a célula no admin, então uma
 * fileira pode ter escada onde a vizinha não tem. O corte muda só a
 * aparência: a elevação continua saindo de `getRowHeight`, nunca de uma
 * conta de tan() nova.
 */
function Floor() {
  const spacing = cinemaConfig.floor.rowSpacing
  const halfWidth = cinemaConfig.room.halfWidth
  const layout = useCinemaStore(s => s.layout)
  /* Fileiras da sala ativa (inclui a faixa de corredor, que só ocupa
     posição na sequência de degraus). */
  const rowCount = layout.rows.length

  const steps = useMemo(() => {
    const list: Array<{ z: number; depth: number; height: number }> = []
    /* Piso frontal plano: da tela até o fim da fileira A (elevação zero) */
    const frontStart = cinemaConfig.room.frontFloorStartZ
    const frontEnd = getRowBackZ(0)
    list.push({ z: (frontStart + frontEnd) / 2, depth: frontEnd - frontStart, height: 0 })
    /* Degraus: fileira B até a última */
    for (let i = 1; i < rowCount; i++) {
      list.push({ z: getRowZ(i), depth: spacing, height: getRowHeight(i) })
    }
    /* Patamar do fundo da sala */
    const lastBack = getRowBackZ(rowCount - 1)
    const backEnd = cinemaConfig.room.backZ
    list.push({ z: (lastBack + backEnd) / 2, depth: backEnd - lastBack, height: getRowHeight(rowCount - 1) })
    return list
  }, [rowCount, spacing])

  /* Fatiamento em X (±(halfWidth + 0,5)) POR DEGRAU: steps[i] é o degrau
     da fileira i — o degrau 0 é o piso frontal (a plataforma da fileira A)
     e o patamar do fundo (índice rowCount) fica com os espaços da última
     fileira, para a passagem não acabar na borda. */
  const stepSegments = useMemo(() => {
    const xMin = -(halfWidth + 0.5)
    const xMax = halfWidth + 0.5
    return steps.map((_, index) => {
      const rowIndex = Math.min(index, rowCount - 1)
      return splitFloorSegments(getAisleRanges(getStairColumnsForRow(layout, rowIndex)), xMin, xMax)
    })
  }, [steps, layout, halfWidth, rowCount])

  return <>
    {steps.flatMap((step, index) => {
      const top = Math.max(step.height, 0)
      const boxHeight = top + 0.1
      /* Espelho do degrau: quanto ele sobe em relação ao anterior. Zero no
         piso frontal e no patamar do fundo — aí não há borda a acender. */
      const riser = top - (index > 0 ? Math.max(steps[index - 1].height, 0) : 0)
      const frontZ = step.z - step.depth / 2

      return stepSegments[index].map((segment, segmentIndex) => {
        const width = segment.xMax - segment.xMin
        const centerX = (segment.xMin + segment.xMax) / 2
        const key = `step-${index}-${segmentIndex}`

        if (!segment.aisle) {
          return (
            <mesh key={key} position={[centerX, top - boxHeight / 2, step.z]} material={FLOOR_MAT} receiveShadow>
              <boxGeometry args={[width, boxHeight, step.depth]} />
            </mesh>
          )
        }

        return (
          <group key={key}>
            <mesh position={[centerX, top - boxHeight / 2, step.z]} material={STAIR_MAT} receiveShadow>
              <boxGeometry args={[width, boxHeight, step.depth]} />
            </mesh>
            {riser > 0.001 && <>
              {/* Listra de borda: topo do degrau, rente à aresta frontal. */}
              <mesh position={[centerX, top + 0.01, frontZ + 0.03]}>
                <boxGeometry args={[width, 0.02, 0.06]} />
                <primitive object={NOSING_MAT} attach="material" />
              </mesh>
              {/* LED no espelho: face vertical entre o degrau anterior e
                  este, recuado 5 mm para não encostar no piso. */}
              <mesh position={[centerX, top - riser / 2, frontZ - 0.015]}>
                <boxGeometry args={[width, Math.max(riser - 0.04, 0.02), 0.02]} />
                <primitive object={RISER_LED_MAT} attach="material" />
              </mesh>
            </>}
          </group>
        )
      })
    })}
  </>
}

/**
 * Casca da sala: as duas paredes laterais e a traseira compartilham altura e
 * alinhamento em Z. As pontas das laterais (`WALL_BACK_Z`) é onde a traseira
 * encosta — o canto fecha sem fresta e sem o comprimento ficar escrito duas
 * vezes, que é a mesma regra de fonte única do `cinemaConfig`.
 */
const WALL_HEIGHT = 6
const WALL_CENTER_Z = -0.5
const WALL_LENGTH = 26
/** Face de trás das laterais (z = 12,5 m): onde a parede traseira começa. */
const WALL_BACK_Z = WALL_CENTER_Z + WALL_LENGTH / 2

function Auditorium() {
  return <>
    <color attach="background" args={['#090b10']} />
    {/* Nevoeiro afasta o fundo do quadro. Na vista de cima a câmera fica a
        ~33 m da tela, então o alcance precisa ser maior que o da vista da
        poltrona (onde nada passa de ~21 m) para a tela não sumir. */}
    <fog attach="fog" args={['#090b10', 24, 75]} />
    <ambientLight intensity={0.7} />
    <spotLight position={[0,9,-7]} angle={0.75} penumbra={0.8} intensity={95} color="#dce8ff" castShadow />
    <pointLight position={[0,3,-8.6]} intensity={16} color="#719dff" />
    <Floor />
    <mesh position={[0,3.1,-10.8]}><boxGeometry args={[17.4,7.1,0.35]} /><meshStandardMaterial color="#242630" roughness={0.8} /></mesh>
    <mesh position={[cinemaConfig.room.screenPosition.x, cinemaConfig.room.screenPosition.y, cinemaConfig.room.screenPosition.z]}><planeGeometry args={[cinemaConfig.room.screenSize.width, cinemaConfig.room.screenSize.height]} /><meshBasicMaterial color="#000000" /></mesh>
    {/* Trailer do filme no telão: iframe do YouTube projetado no plano da
        tela. Monta com a sala, então já roda ao entrar na etapa de assentos,
        sem exigir a escolha de uma poltrona. */}
    <ScreenTrailer />
    <mesh position={[0,0.3,-10.3]}><boxGeometry args={[17.4,0.45,0.6]} /><meshStandardMaterial color="#4b252d" /></mesh>
    {/* Poltronas do modelo GLB. Enquanto o arquivo carrega a sala fica sem
        poltronas (o download já começou no boot); se ele falhar, valem as
        cadeiras procedurais. */}
    <ModelFallback fallback={<ProceduralSeats />}>
      <Suspense fallback={null}>
        <ModelSeats />
      </Suspense>
    </ModelFallback>
    {/* Paredes altas o bastante para cobrir a última fileira (2,64 m).
        A parede é centrada em ±halfWidth, então a face que a sala enxerga
        fica em halfWidth − wallThickness/2 — é aí que as arandelas encostam. */}
    {[-1, 1].map(side => (
      <mesh key={side} position={[side * cinemaConfig.room.halfWidth, WALL_HEIGHT / 2, WALL_CENTER_Z]}>
        <boxGeometry args={[cinemaConfig.room.wallThickness, WALL_HEIGHT, WALL_LENGTH]} />
        <meshStandardMaterial color="#282a33" />
      </mesh>
    ))}
    {/* Parede traseira: fecha o vão atrás da última fileira — sem ela dá para
        enxergar o fundo da sala aberto, tanto na vista de cima quanto olhando
        de lado a partir das últimas fileiras. A face frontal encosta nas
        pontas das laterais (WALL_BACK_Z) e a traseira chega até o fim do piso
        (backZ), para não sobrar ladrilho espiando por trás na vista de cima. */}
    <mesh position={[0, WALL_HEIGHT / 2, (WALL_BACK_Z + cinemaConfig.room.backZ) / 2]}>
      <boxGeometry args={[
        cinemaConfig.room.halfWidth * 2 + cinemaConfig.room.wallThickness,
        WALL_HEIGHT,
        cinemaConfig.room.backZ - WALL_BACK_Z,
      ]} />
      <meshStandardMaterial color="#282a33" />
    </mesh>
    {/* Arandelas up/down nas laterais: caixa preta rente ao muro e leque de
        luz laranja para cima e para baixo (foto de referência). */}
    <WallSconces />
    <ContactShadows position={[0,0.01,0]} opacity={0.32} scale={22} blur={2.8} far={8} />
    <LookInput />
    <CameraRig />
  </>
}
export default function CinemaScene() {
  /* A câmera nasce já na vista de cima: o CinemaScene só monta ao entrar na
     etapa de assentos, então não há voo de entrada — a prévia abre parada na
     sala inteira e desce para a poltrona no primeiro clique. */
  const { overviewPosition } = cinemaConfig.viewer
  return <div className="scene-canvas"><Canvas shadows camera={{ position:[overviewPosition.x, overviewPosition.y, overviewPosition.z], fov:58 }} dpr={[1,1.7]}><Suspense fallback={null}><Auditorium /></Suspense></Canvas><div className="scene-vignette"/><LookButtons /></div>
}
