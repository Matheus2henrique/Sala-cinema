import * as THREE from 'three'
import { cinemaConfig } from '../config/cinemaConfig'

const ANGLE_RADIANS = (cinemaConfig.floor.angleDegrees * Math.PI) / 180
const RISE_PER_ROW = cinemaConfig.floor.rowSpacing * Math.tan(ANGLE_RADIANS)

/**
 * Elevação do piso para a fileira informada.
 * Índice 0 = fileira A (elevação zero, mais baixa e próxima à tela).
 * Ref.: seção 5 do plano — `rowIndex * rowSpacing * tan(angle)`.
 */
export function getRowHeight(rowIndex: number): number {
  return rowIndex * RISE_PER_ROW
}

/** Posição Z central da fileira. */
export function getRowZ(rowIndex: number): number {
  return cinemaConfig.room.firstRowZ + rowIndex * cinemaConfig.floor.rowSpacing
}

/** Início da faixa da fileira (lado da tela). */
export function getRowFrontZ(rowIndex: number): number {
  return getRowZ(rowIndex) - cinemaConfig.floor.rowSpacing / 2
}

/** Fim da faixa da fileira (lado do fundo). */
export function getRowBackZ(rowIndex: number): number {
  return getRowZ(rowIndex) + cinemaConfig.floor.rowSpacing / 2
}

type SeatGeometry = { x: number; z: number; rowIndex: number }

/** Posição 3D da poltrona sobre o piso elevado. Ref.: seção 6. */
export function getSeatPosition(seat: SeatGeometry) {
  return { x: seat.x, y: getRowHeight(seat.rowIndex), z: seat.z }
}

/** Posição dos olhos de quem ocupa a poltrona selecionada. Ref.: seção 9. */
export function getViewerCameraPosition(seat: SeatGeometry) {
  return {
    x: seat.x,
    y: getRowHeight(seat.rowIndex) + cinemaConfig.viewer.eyeHeightAboveFloor,
    z: seat.z,
  }
}

const screenVec = new THREE.Vector3(
  cinemaConfig.room.screenPosition.x,
  cinemaConfig.room.screenPosition.y,
  cinemaConfig.room.screenPosition.z,
)
const eyeVec = new THREE.Vector3()

/**
 * Distância em linha reta entre os olhos simulados e o centro da tela.
 * Usa coordenadas 3D completas (não apenas o índice da fileira), então
 * assentos laterais também são descontados. Ref.: seção 11.
 */
export function getSeatScreenDistance(seat: SeatGeometry): number {
  const eye = getViewerCameraPosition(seat)
  return eyeVec.set(eye.x, eye.y, eye.z).distanceTo(screenVec)
}
