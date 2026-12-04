import { create } from 'zustand'
import { SEATS } from '../data/seats'

type Step = 'catalogo' | 'assentos'
type Store = {
  step: Step
  movieId: string | null
  selected: string
  setStep: (step: Step) => void
  selectMovie: (id: string) => void
  setSelected: (id: string) => void
}

export const useCinemaStore = create<Store>((set) => ({
  step: 'catalogo',
  movieId: null,
  selected: 'D06',
  setStep: (step) => set({ step }),
  selectMovie: (id) => set({ movieId: id, step: 'assentos' }),
  setSelected: (id) => {
    const seat = SEATS.find((s) => s.id === id)
    if (seat && !seat.occupied) set({ selected: id })
  },
}))
