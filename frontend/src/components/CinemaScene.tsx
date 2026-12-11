import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, useGLTF } from '@react-three/drei'
import { Component, Suspense, useLayoutEffect, useMemo } from 'react'
import type { ReactNode } from 'react'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import ScreenTrailer from '../components/ScreenTrailer'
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

/* Poltrona moderna voltada para a tela (-z): estofado, encosto com encosto de cabeça, braços e porta-copo */
function Chair({ x, y, z, id, selected, occupied, vip, kind }: {x:number;y:number;z:number;id:string;selected:boolean;occupied:boolean;vip:boolean;kind:string}) {
  const setSelected = useCinemaStore(s => s.setSelected)
  const color = occupied ? '#3c3c43' : selected ? '#d8384f' : kind === 'wheelchair' ? '#2f6fd0' : kind === 'companion' ? '#d9d9de' : vip ? '#a85b38' : '#8e2435'
  const body = bodyMat(color)
  /* O grupo inteiro acompanha a elevação da fileira (plano: seção 6) */
  return <group position={[x,y,z]} onClick={(e) => { e.stopPropagation(); setSelected(id) }}>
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
      onClick={(e) => { e.stopPropagation(); setSelected(seat.id) }}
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
  useFrame((_, delta) => {
    const seat = selected ? seats.find(s => s.id === selected) : null
    if (seat) {
      /* Olhos na altura da fileira + altura dos olhos: interpola X, Y e Z (seção 10) */
      const eye = getViewerCameraPosition(seat)
      desired.set(eye.x, eye.y, eye.z)
      target.set(
        cinemaConfig.room.screenPosition.x,
        cinemaConfig.room.screenPosition.y,
        cinemaConfig.room.screenPosition.z,
      )
    } else {
      /* Nenhuma poltrona escolhida: vista de cima da sala inteira — poltronas
         e tela no mesmo quadro. Foco no meio da sala, não na tela, senão as
         fileiras do fundo sairiam para fora do enquadramento. */
      const { overviewPosition, overviewTarget } = cinemaConfig.viewer
      desired.set(overviewPosition.x, overviewPosition.y, overviewPosition.z)
      target.set(overviewTarget.x, overviewTarget.y, overviewTarget.z)
    }
    /* Exponencial suave: ~750 ms para 95% do percurso, sem saltos */
    const ease = 1 - Math.exp(-delta * 4)
    camera.position.lerp(desired, ease)
    lookPoint.set(0, 0, -1).applyQuaternion(camera.quaternion).add(camera.position)
    lookPoint.lerp(target, ease)
    camera.lookAt(lookPoint)
  })
  return null
}

/**
 * Piso em plataformas por fileira (Estratégia B do plano, seção 7):
 * piso frontal plano, um degrau por fileira e patamar do fundo.
 * A altura vem sempre de getRowHeight — mesma regra das poltronas e da câmera.
 */
function Floor() {
  const spacing = cinemaConfig.floor.rowSpacing
  const halfWidth = cinemaConfig.room.halfWidth
  /* Fileiras da sala ativa (inclui a faixa de corredor, que só ocupa
     posição na sequência de degraus). */
  const rowCount = useCinemaStore(s => s.layout.rows).length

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

  return <>
    {steps.map((step, index) => {
      const top = Math.max(step.height, 0)
      const boxHeight = top + 0.1
      return (
        <mesh key={index} position={[0, top - boxHeight / 2, step.z]} receiveShadow>
          <boxGeometry args={[halfWidth * 2 + 1, boxHeight, step.depth]} />
          <meshStandardMaterial color="#171920" roughness={0.95} />
        </mesh>
      )
    })}
  </>
}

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
    <mesh position={[cinemaConfig.room.screenPosition.x, cinemaConfig.room.screenPosition.y, cinemaConfig.room.screenPosition.z]}><planeGeometry args={[cinemaConfig.room.screenSize.width, cinemaConfig.room.screenSize.height]} /><meshBasicMaterial color="#d9e4f2" /></mesh>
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
    {/* Paredes altas o bastante para cobrir a última fileira (2,64 m) */}
    {[-8.6,8.6].map(x => <mesh key={x} position={[x,3,-0.5]}><boxGeometry args={[0.18,6,26]} /><meshStandardMaterial color="#282a33" /></mesh>)}
    <ContactShadows position={[0,0.01,0]} opacity={0.32} scale={22} blur={2.8} far={8} />
    <CameraRig />
  </>
}
export default function CinemaScene() {
  /* A câmera nasce já na vista de cima: o CinemaScene só monta ao entrar na
     etapa de assentos, então não há voo de entrada — a prévia abre parada na
     sala inteira e desce para a poltrona no primeiro clique. */
  const { overviewPosition } = cinemaConfig.viewer
  return <div className="scene-canvas"><Canvas shadows camera={{ position:[overviewPosition.x, overviewPosition.y, overviewPosition.z], fov:58 }} dpr={[1,1.7]}><Suspense fallback={null}><Auditorium /></Suspense></Canvas><div className="scene-vignette"/><div className="screen-label">TELA DO CINEMA</div></div>
}
