import { create } from 'zustand'
import { getActiveRoom } from '../api/rooms'
import { defaultSeatLayout, layoutToSeats, type SeatLayout } from '../data/roomLayout'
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
  /**
   * Alvo do giro do olhar, em radianos (0 = olhando para a tela).
   *
   * É **transitório**: só difere de zero enquanto o usuário segura o arrasto
   * sobre a cena, o botão ‹ › ou a seta do teclado. Ao soltar, volta a zero e
   * o `CameraRig` interpola o olhar de volta para a tela — comportamento
   * elástico, sem estado persistente.
   */
  lookYaw: number
  /**
   * Som do telão ligado — **fonte única de verdade** dos dois botões: o do
   * canto da prévia (`.look-controls`) e o do próprio telão.
   *
   * O clique só escreve aqui; quem aplicar no player é o `ScreenTrailer`,
   * dentro da mesma tarefa do gesto (o navegador exige ativação do usuário
   * para começar a tocar com som). Depois, o `isMuted()` real é devolvido
   * para cá: se o navegador recusar o `unMute()`, os dois botões mostram a
   * verdade juntos — é isso que impede a dessincronização.
   */
  soundOn: boolean
  /**
   * Sala ativa vinda do painel admin (backend). Enquanto não carrega — ou se
   * o backend estiver offline — valem os dados mockados de `data/seats.ts`.
   */
  layout: SeatLayout
  seats: typeof SEATS
  /** Nome da sala ativa (exibe no card de sessão); `null` = usa o mock. */
  roomName: string | null
  /** Trailer configurado no telão pela sala ativa; `null` = trailer do filme. */
  trailerYoutubeId: string | null
  /**
   * Pôster da sala ativa no catálogo; `null` = mantém os pôsteres padrão
   * dos filmes. Vem do campo "Pôster do catálogo" do painel admin.
   */
  posterUrl: string | null
  setStep: (step: Step) => void
  selectMovie: (id: string) => void
  setSelected: (id: string) => void
  /**
   * Define o alvo do giro do olhar (radianos). O `CameraRig` é quem limita ao
   * intervalo de `viewer.look.yawLimitDeg` e interpola até ele.
   */
  setLookYaw: (yaw: number) => void
  /** Liga/desliga o som do trailer (refletido nos dois botões). */
  setSoundOn: (on: boolean) => void
  /** Busca a sala ativa no backend e aplica layout/trailer dela. */
  loadActiveRoom: () => Promise<void>
}

const defaultLayout = defaultSeatLayout()

export const useCinemaStore = create<Store>((set, get) => ({
  step: 'catalogo',
  movieId: null,
  selected: null,
  lookYaw: 0,
  soundOn: false,
  layout: defaultLayout,
  seats: SEATS,
  roomName: null,
  trailerYoutubeId: null,
  posterUrl: null,
  setStep: (step) => set({ step }),
  /* Trocar de filme volta para a vista de cima, sem poltrona escolhida. */
  selectMovie: (id) => set({ movieId: id, step: 'assentos', selected: null }),
  setLookYaw: (lookYaw) => set({ lookYaw }),
  setSoundOn: (soundOn) => set({ soundOn }),
  setSelected: (id) => {
    const seat = get().seats.find((s) => s.id === id)
    if (seat && !seat.occupied) set({ selected: id })
  },
  loadActiveRoom: async () => {
    try {
      const room = await getActiveRoom()
      if (!room?.seatLayout) {
        /* Sem sala ativa ou sem layout salvo: mantém o mock, mas o nome e o
           trailer da sala (quando existirem) continuam valendo. */
        set({
          roomName: room?.name ?? null,
          trailerYoutubeId: room?.trailerYoutubeId ?? null,
          posterUrl: room?.posterUrl ?? null,
        })
        return
      }
      set({
        layout: room.seatLayout,
        seats: layoutToSeats(room.seatLayout),
        roomName: room.name,
        trailerYoutubeId: room.trailerYoutubeId,
        posterUrl: room.posterUrl,
        /* A troca de layout invalida a poltrona escolhida (pode não existir). */
        selected: null,
      })
    } catch {
      /* Backend offline: a bilheteria segue com o layout mockado. */
    }
  },
}))
