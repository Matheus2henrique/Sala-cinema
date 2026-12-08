import { create } from 'zustand'
import { SEATS } from '../data/seats'

type Step = 'catalogo' | 'assentos'
type Store = {
  step: Step
  movieId: string | null
  /**
   * `null` = nenhuma poltrona escolhida. É o estado ao entrar na etapa de
   * assentos: a prévia 3D fica na vista de cima da sala em vez de já abrir
   * dentro de uma poltrona.
   */
  selected: string | null
  setStep: (step: Step) => void
  selectMovie: (id: string) => void
  setSelected: (id: string) => void
}

export const useCinemaStore = create<Store>((set) => ({
  step: 'catalogo',
  movieId: null,
  selected: null,
  setStep: (step) => set({ step }),
  /* Trocar de filme volta para a vista de cima, sem poltrona escolhida. */
  selectMovie: (id) => set({ movieId: id, step: 'assentos', selected: null }),
  setSelected: (id) => {
    const seat = SEATS.find((s) => s.id === id)
    if (seat && !seat.occupied) set({ selected: id })
  },
}))
