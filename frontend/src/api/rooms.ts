import type { SeatLayout } from '../data/roomLayout'

/**
 * Backend CineVista (NestJS, porta 3001 com prefixo `/api`).
 * `VITE_API_URL` sobrescreve em produção/preview.
 */
export const API_BASE =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ??
  'http://localhost:3001/api'

/** Registro de sala como o backend devolve (`Room` do Prisma). */
export type RoomRecord = {
  id: string
  name: string
  isActive: boolean
  trailerYoutubeId: string | null
  /** URL do pôster no catálogo; `null` = catálogo usa os pôsteres padrão. */
  posterUrl: string | null
  seatLayout: SeatLayout | null
}

export type RoomPayload = {
  name: string
  trailerYoutubeId?: string | null
  /** `''`/`null` limpa o pôster; `undefined` não mexe no campo. */
  posterUrl?: string | null
  seatLayout?: SeatLayout
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null
    throw new Error(body?.message ?? `Erro ${res.status} ao falar com o backend`)
  }
  /* O NestJS responde com corpo vazio quando o resultado é `null`
     (ex.: nenhuma sala ativa), então o parse é tolerante. */
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

export const listRooms = () => request<RoomRecord[]>('/rooms')

/** `null` quando nenhuma sala está ativa (ou backend offline). */
export const getActiveRoom = () => request<RoomRecord | null>('/rooms/active')

export const createRoom = (data: RoomPayload) =>
  request<RoomRecord>('/rooms', { method: 'POST', body: JSON.stringify(data) })

export const updateRoom = (id: string, data: Partial<RoomPayload>) =>
  request<RoomRecord>(`/rooms/${id}`, { method: 'PUT', body: JSON.stringify(data) })

export const activateRoom = (id: string) =>
  request<RoomRecord>(`/rooms/${id}/activate`, { method: 'POST' })

export const deleteRoom = (id: string) =>
  request<{ id: string }>(`/rooms/${id}`, { method: 'DELETE' })

/**
 * Aceita URL completa (`youtube.com/watch?v=...`, `youtu.be/...`,
 * `/embed/...`, `/shorts/...`) ou o ID direto de 11 caracteres.
 */
export function extractYoutubeId(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const fromUrl = value.match(
    /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/,
  )
  if (fromUrl) return fromUrl[1]
  return /^[\w-]{11}$/.test(value) ? value : null
}
