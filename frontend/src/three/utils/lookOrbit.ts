import * as THREE from 'three'

/**
 * Eixo vertical do mundo: tanto o giro do olhar (poltrona) quanto a órbita
 * da vista de cima são rotações em torno dele. Compartilhado com a cena.
 */
export const WORLD_UP = new THREE.Vector3(0, 1, 0)

/**
 * Meta de yaw ao **arrastar** na vista de cima.
 *
 * O arrasto é sempre **relativo à base atual** (`baseYaw`): sem isso, o
 * primeiro movimento de quem arrasta a partir da base 180° pulava o alvo
 * para perto de zero e a sala girava sozinha. O deslocamento é limitado a
 * ±`limit` (meia volta) a partir da base — é isso que faz a ponta do
 * alcance ser alcançável por "passar do fim": o `clamp` deixa o alvo
 * **exatamente** na ponta, que é o sinal de trava.
 */
export function overviewDragGoal(
  baseYaw: number,
  dx: number,
  yawPerPixel: number,
  limit: number,
): number {
  return baseYaw + THREE.MathUtils.clamp(dx * yawPerPixel, -limit, limit)
}

/**
 * Ao **soltar** na vista de cima: chegou a uma das pontas do alcance
 * (±meia volta a partir da base — a orientação oposta) → aquilo vira a nova
 * **base** e o alvo fica parado lá; chegou a menos → o alvo volta para a
 * base atual e a mola faz a animação de retorno.
 *
 * `baseYaw` é mantido **sem normalização** de propósito: a base é o ângulo
 * continuo de uma roda com trava a cada meia volta (0 → π → 2π …), então a
 * outra ponta de qualquer base é sempre a visão oposta — da base frontal
 * (π), arrastar para qualquer ponta trava de volta na vista inicial (0 ou
 * 2π, a mesma orientação). `sin`/`cos` da órbita não se importam com
 * voltas acumuladas.
 */
export function overviewReleaseGoal(
  currentGoal: number,
  baseYaw: number,
  limit: number,
): { baseYaw: number; goal: number } {
  const atEnd =
    currentGoal <= baseYaw - limit + 1e-6 ||
    currentGoal >= baseYaw + limit - 1e-6
  return atEnd ? { baseYaw: currentGoal, goal: currentGoal } : { baseYaw, goal: baseYaw }
}

/**
 * Posição da câmera na **órbita** da vista de cima: a posição inicial
 * (`origin`) girada em torno do foco (`target`) pelo `yaw`.
 *
 * Só rotação em torno do eixo vertical — a altura (Y) e, com ela, a
 * inclinação da câmera **nunca mudam**: o usuário gira a sala na horizontal,
 * mas não existe alavanca para olhar para baixo ou para cima.
 */
export function getOrbitPosition(
  out: THREE.Vector3,
  origin: { x: number; y: number; z: number },
  target: THREE.Vector3,
  yaw: number,
): THREE.Vector3 {
  return out
    .set(origin.x, origin.y, origin.z)
    .sub(target)
    .applyAxisAngle(WORLD_UP, yaw)
    .add(target)
}
