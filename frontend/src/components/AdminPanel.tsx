import { useCallback, useEffect, useState, type MouseEvent } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Film,
  GripVertical,
  Pencil,
  Play,
  Plus,
  Power,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import {
  activateRoom,
  createRoom,
  deleteRoom,
  extractYoutubeId,
  listRooms,
  updateRoom,
  type RoomRecord,
} from '../api/rooms'
import { defaultSeatLayout, renumberRow, type SeatLayout, type SeatLayoutSeat } from '../data/roomLayout'
import { MAP_COLUMNS } from '../data/seats'
import { getStairColumnsForRow } from '../three/utils/aisleGeometry'
import { useCinemaStore } from '../store/useCinemaStore'

/**
 * Painel administrativo — rota secreta `#/admin`.
 *
 * Daqui o admin cria/edita salas, reordena as fileiras (arraste ou setas),
 * marca poltronas indisponíveis e escolhe o trailer do telão. Tudo é
 * persistido no backend (Prisma/Postgres); ao ativar uma sala, a bilheteria
 * passa a usá-la.
 */

type Draft = {
  /** `null` = sala nova ainda não criada. */
  id: string | null
  name: string
  /** URL do YouTube ou ID de 11 caracteres (string vazia = sem trailer). */
  trailer: string
  /** URL da imagem que aparece no catálogo (string vazia = pôster padrão). */
  poster: string
  layout: SeatLayout
}

const emptyDraft = (): Draft => ({
  id: null,
  name: '',
  trailer: '',
  poster: '',
  layout: defaultSeatLayout(),
})

const seatCount = (layout: SeatLayout) =>
  layout.rows.reduce((total, row) => total + row.seats.length, 0)

export default function AdminPanel() {
  const loadActiveRoom = useCinemaStore(s => s.loadActiveRoom)

  const [rooms, setRooms] = useState<RoomRecord[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  const refresh = useCallback(async () => {
    try {
      setRooms(await listRooms())
      setError(null)
    } catch (err) {
      /* Mantém a lista anterior (se houver) e avisa que o backend caiu. */
      setRooms(prev => prev ?? [])
      setError(err instanceof Error ? err.message : 'Falha ao falar com o backend')
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const flash = (message: string) => {
    setNotice(message)
    window.setTimeout(() => setNotice(current => (current === message ? null : current)), 3200)
  }

  /* ---- navegação lista ↔ editor ---- */

  const startNew = () => {
    setDraft(emptyDraft())
    setNotice(null)
  }

  const startEdit = (room: RoomRecord) => {
    setDraft({
      id: room.id,
      name: room.name,
      trailer: room.trailerYoutubeId ?? '',
      poster: room.posterUrl ?? '',
      layout: room.seatLayout ?? defaultSeatLayout(),
    })
    setNotice(null)
  }

  const closeDraft = () => setDraft(null)

  /* ---- edição do layout ---- */

  const patchDraft = (patch: Partial<Draft>) =>
    setDraft(current => (current ? { ...current, ...patch } : current))

  /** Reordena as fileiras: `from` passa para a posição `to`. */
  const moveRow = (from: number, to: number) => {
    setDraft(current => {
      if (!current || to < 0 || to >= current.layout.rows.length) return current
      const rows = [...current.layout.rows]
      const [moved] = rows.splice(from, 1)
      rows.splice(to, 0, moved)
      return { ...current, layout: { ...current.layout, rows } }
    })
  }

  /** Clique = alternar indisponível; Shift+clique = alternar VIP. */
  const toggleSeat = (rowIndex: number, seatIndex: number, vip: boolean) => {
    setDraft(current => {
      if (!current) return current
      const rows = current.layout.rows.map((row, index) => {
        if (index !== rowIndex) return row
        const seats = row.seats.map((seat, position) => {
          if (position !== seatIndex) return seat
          return vip
            ? { ...seat, category: seat.category === 'vip' ? 'standard' as const : 'vip' as const }
            : { ...seat, occupied: !seat.occupied }
        })
        return { ...row, seats }
      })
      return { ...current, layout: { ...current.layout, rows } }
    })
  }

  /** Acrescenta uma poltrona na célula vazia (coluna da grade). */
  const addSeat = (rowIndex: number, mapColumn: number) => {
    setDraft(current => {
      if (!current) return current
      const rows = current.layout.rows.map((row, index) => {
        if (index !== rowIndex || row.aisle) return row
        if (row.seats.some(seat => seat.mapColumn === mapColumn)) return row
        const seats = [
          ...row.seats,
          { number: 0, mapColumn, category: 'standard' as const, kind: 'standard' as const, occupied: false },
        ]
        return renumberRow({ ...row, seats })
      })
      return { ...current, layout: { ...current.layout, rows } }
    })
  }

  /** Apaga a poltrona da fileira (e renumera as restantes). */
  const removeSeat = (rowIndex: number, mapColumn: number) => {
    setDraft(current => {
      if (!current) return current
      const rows = current.layout.rows.map((row, index) => {
        if (index !== rowIndex) return row
        return renumberRow({
          ...row,
          seats: row.seats.filter(seat => seat.mapColumn !== mapColumn),
        })
      })
      return { ...current, layout: { ...current.layout, rows } }
    })
  }

  /**
   * Alterna UM espaço (fileira × coluna) como escada — não a coluna inteira.
   * Clique põe, clique de novo tira; só aquele espaço muda.
   *
   * Na primeira pintura da fileira a lista efetiva dela (manual, legada ou
   * detectada) é materializada em `row.stair`: a partir daí aquela fileira
   * é 100% manual, sem a detecção automática voltar a mexer no que o admin
   * escolheu. A fileira guarda a própria lista, então reordenar no admin
   * leva a escada junto.
   */
  const toggleStair = (rowIndex: number, mapColumn: number) => {
    setDraft(current => {
      if (!current) return current
      const rows = current.layout.rows.map((row, index) => {
        if (index !== rowIndex) return row
        const next = new Set(getStairColumnsForRow(current.layout, index))
        if (next.has(mapColumn)) next.delete(mapColumn)
        else next.add(mapColumn)
        return { ...row, stair: [...next].sort((a, b) => a - b) }
      })
      return { ...current, layout: { ...current.layout, rows } }
    })
  }

  /* ---- ações no backend ---- */

  const saveDraft = async () => {
    if (!draft) return
    const name = draft.name.trim()
    if (!name) {
      setError('Dê um nome para a sala antes de salvar.')
      return
    }
    const trailer = extractYoutubeId(draft.trailer)
    if (draft.trailer.trim() && !trailer) {
      setError('Trailer inválido: cole a URL do YouTube ou o ID de 11 caracteres.')
      return
    }
    /* Mesma regra do backend: URL absoluta, caminho local ou data URI. */
    const poster = draft.poster.trim()
    if (poster && !/^(https?:\/\/|\/\/|\/|\.\/|data:image\/)/i.test(poster)) {
      setError('Pôster inválido: cole a URL da imagem (https://… ou /caminho.jpg).')
      return
    }

    setBusy(true)
    setError(null)
    try {
      const payload = {
        name,
        trailerYoutubeId: trailer,
        posterUrl: poster || null,
        seatLayout: draft.layout,
      }
      const saved = draft.id ? await updateRoom(draft.id, payload) : await createRoom(payload)
      await refresh()
      setDraft({
        id: saved.id,
        name: saved.name,
        trailer: saved.trailerYoutubeId ?? '',
        poster: saved.posterUrl ?? '',
        layout: saved.seatLayout ?? draft.layout,
      })
      /* Se a sala editada é a ativa, a bilheteria recarrega na hora. */
      if (saved.isActive) await loadActiveRoom()
      flash(draft.id ? 'Alterações salvas.' : 'Sala criada. Ative-a para a bilheteria usá-la.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao salvar a sala.')
    } finally {
      setBusy(false)
    }
  }

  const activate = async (id: string) => {
    setBusy(true)
    setError(null)
    try {
      await activateRoom(id)
      await refresh()
      await loadActiveRoom()
      flash('Sala ativada: a bilheteria já usa este layout e este trailer.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao ativar a sala.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (room: RoomRecord) => {
    if (!window.confirm(`Excluir a sala "${room.name}"? Essa ação não pode ser desfeita.`)) return
    setBusy(true)
    setError(null)
    try {
      await deleteRoom(room.id)
      await refresh()
      await loadActiveRoom()
      flash('Sala excluída.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao excluir a sala.')
    } finally {
      setBusy(false)
    }
  }

  /* ---- render ---- */

  const trailerPreview = draft ? extractYoutubeId(draft.trailer) : null

  return (
    <main className="app-shell admin-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark"><Film size={19} /></div>
          <span>CINE<span className="brand-accent">VISTA</span></span>
          <span className="brand-tag">PAINEL ADMIN</span>
        </div>
        <div className="top-meta">
          <button className="back-link" onClick={() => { window.location.hash = '' }}>
            <ArrowLeft size={13} /> Voltar à bilheteria
          </button>
        </div>
      </header>

      <section className="content">
        <div className="heading-row">
          <div>
            <div className="eyebrow">GESTÃO DE SALAS <span className="eyebrow-line" /></div>
            <h1>Salas do <em>cinema.</em></h1>
            <p className="subtitle">Crie salas, ordene as poltronas e defina o trailer do telão.</p>
          </div>
          {!draft && (
            <button className="continue-button admin-new" onClick={startNew}>
              <Plus size={16} /> Nova sala
            </button>
          )}
        </div>

        {notice && <div className="admin-notice">{notice}</div>}
        {error && (
          <div className="admin-error">
            {error}
            {error.includes('backend') || error.includes('fetch') ? (
              <small>Rode o backend com <code>npm run start:dev</code> (porta 3001) e o Postgres do Docker.</small>
            ) : null}
          </div>
        )}

        {draft ? (
          <AdminEditor
            draft={draft}
            busy={busy}
            trailerPreview={trailerPreview}
            onPatch={patchDraft}
            onMoveRow={moveRow}
            onToggleSeat={toggleSeat}
            onAddSeat={addSeat}
            onRemoveSeat={removeSeat}
            onToggleStair={toggleStair}
            onDragState={(from, over) => { setDragIndex(from); setOverIndex(over) }}
            dragIndex={dragIndex}
            overIndex={overIndex}
            onSave={saveDraft}
            onClose={closeDraft}
          />
        ) : rooms === null ? (
          <div className="admin-empty">Carregando salas…</div>
        ) : rooms.length === 0 ? (
          <div className="admin-empty">
            Nenhuma sala cadastrada ainda. Crie a primeira sala para começar.
          </div>
        ) : (
          <div className="admin-room-grid">
            {rooms.map(room => (
              <article key={room.id} className={`admin-room-card${room.isActive ? ' active' : ''}`}>
                <div className="admin-room-head">
                  <h3>{room.name}</h3>
                  {room.isActive && <span className="admin-badge">ATIVA</span>}
                </div>
                <div className="admin-room-stats">
                  <span>{room.seatLayout ? seatCount(room.seatLayout) : '—'} poltronas</span>
                  <span>{room.seatLayout ? `${room.seatLayout.rows.length} fileiras` : 'layout padrão'}</span>
                  <span>{room.trailerYoutubeId ? `trailer · ${room.trailerYoutubeId}` : 'sem trailer próprio'}</span>
                  <span>{room.posterUrl ? 'com pôster no catálogo' : 'sem pôster'}</span>
                </div>
                <div className="admin-room-actions">
                  <button className="admin-btn" onClick={() => startEdit(room)}>
                    <Pencil size={13} /> Editar
                  </button>
                  {!room.isActive && (
                    <button className="admin-btn primary" disabled={busy} onClick={() => activate(room.id)}>
                      <Power size={13} /> Ativar
                    </button>
                  )}
                  <button
                    className="admin-btn danger"
                    disabled={busy}
                    title="Excluir sala"
                    onClick={() => remove(room)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

        <footer className="footer">
          <span>© 2026 CINEVISTA · PAINEL ADMINISTRATIVO</span>
          <span><Play size={13} /> rota secreta: #/admin</span>
        </footer>
      </section>
    </main>
  )
}

/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */

/** Uma poltrona na grade do editor (clique depende do modo ativo). */
function AdminSeatDot({
  seat,
  stair = false,
  title,
  onClick,
}: {
  seat: SeatLayoutSeat
  /** Modo escada: a célula recebe a pintura da faixa de escada. */
  stair?: boolean
  title: string
  onClick: (event: MouseEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      className={[
        'admin-seat-dot',
        seat.occupied && 'occupied',
        seat.category === 'vip' && 'vip',
        seat.kind === 'wheelchair' && 'wheelchair',
        seat.kind === 'companion' && 'companion',
        stair && 'is-stair',
      ].filter(Boolean).join(' ')}
      style={{ gridColumn: seat.mapColumn }}
      title={title}
      onClick={onClick}
    >
      {seat.kind === 'wheelchair' ? '♿' : seat.kind === 'companion' ? 'A' : seat.number}
    </button>
  )
}

type EditorProps = {
  draft: Draft
  busy: boolean
  trailerPreview: string | null
  dragIndex: number | null
  overIndex: number | null
  onPatch: (patch: Partial<Draft>) => void
  onMoveRow: (from: number, to: number) => void
  onToggleSeat: (rowIndex: number, seatIndex: number, vip: boolean) => void
  onAddSeat: (rowIndex: number, mapColumn: number) => void
  onRemoveSeat: (rowIndex: number, mapColumn: number) => void
  onToggleStair: (rowIndex: number, mapColumn: number) => void
  onDragState: (from: number | null, over: number | null) => void
  onSave: () => void
  onClose: () => void
}

/**
 * Modo de edição da grade:
 * - `block`: clique numa poltrona alterna indisponível (bloqueio manual);
 * - `grid`: clique numa poltrona a REMOVER da sala; clique no `+` de uma
 *   célula vazia ADICIONA poltrona naquela coluna;
 * - `stair`: clique num espaço (célula) ALTERNA escada naquele espaço
 *   exato — fileira a fileira, sem levar a coluna inteira junto.
 * Em `block`/`grid`, Shift+clique alterna VIP.
 */
type SeatMode = 'block' | 'grid' | 'stair'

function AdminEditor({
  draft,
  busy,
  trailerPreview,
  dragIndex,
  overIndex,
  onPatch,
  onMoveRow,
  onToggleSeat,
  onAddSeat,
  onRemoveSeat,
  onToggleStair,
  onDragState,
  onSave,
  onClose,
}: EditorProps) {
  const [mode, setMode] = useState<SeatMode>('block')
  const posterPreview = draft.poster.trim() || null
  /* Guarda a URL que falhou: muda o texto → volta a tentar mostrar. */
  const [posterError, setPosterError] = useState<string | null>(null)
  /* Espaços de escada por fileira (lista manual ou detecção automática) —
     o modo `stair` pinta e apaga exatamente o que a sala 3D desenha. */
  const stairByRow = draft.layout.rows.map((_, rowIndex) =>
    getStairColumnsForRow(draft.layout, rowIndex),
  )

  return (
    <div className="admin-editor">
      <div className="admin-editor-bar">
        <button className="back-link" onClick={onClose}>
          <X size={13} /> Voltar para a lista
        </button>
        <div className="admin-editor-title">
          <strong>{draft.id ? 'Editando sala' : 'Nova sala'}</strong>
          <span>{seatCount(draft.layout)} poltronas · {draft.layout.rows.length} fileiras</span>
        </div>
        <button className="continue-button admin-save" disabled={busy} onClick={onSave}>
          <Save size={15} /> {busy ? 'Salvando…' : 'Salvar sala'}
        </button>
      </div>

      <div className="admin-fields">
        <label className="admin-field">
          <span>NOME DA SALA</span>
          <input
            type="text"
            value={draft.name}
            placeholder="Ex.: Sala 03 · IMAX"
            onChange={e => onPatch({ name: e.target.value })}
          />
        </label>
        <label className="admin-field">
          <span>TRAILER DO TELÃO (URL OU ID DO YOUTUBE)</span>
          <input
            type="text"
            value={draft.trailer}
            placeholder="https://www.youtube.com/watch?v=…  (vazio = trailer do filme)"
            onChange={e => onPatch({ trailer: e.target.value })}
          />
        </label>
        <label className="admin-field admin-field-poster">
          <span>PÔSTER DO CATÁLOGO (URL DA IMAGEM)</span>
          <input
            type="text"
            value={draft.poster}
            placeholder="https://…/poster.jpg  (vazio = pôster padrão dos filmes)"
            onChange={e => onPatch({ poster: e.target.value })}
          />
        </label>
        {posterPreview && (
          <div className="admin-poster-preview">
            {posterError === posterPreview ? (
              <div className="admin-poster-broken" aria-hidden>
                ✕
              </div>
            ) : (
              <img
                key={posterPreview}
                src={posterPreview}
                alt="Prévia do pôster do catálogo"
                onError={() => setPosterError(posterPreview)}
              />
            )}
            <div>
              <strong>
                {posterError === posterPreview
                  ? 'Não foi possível carregar a imagem'
                  : 'Prévia do pôster'}
              </strong>
              <p>
                {posterError === posterPreview ? (
                  <>
                    Confira se a URL é pública e termina em uma imagem
                    (.jpg/.png). No catálogo ela entra como um card ao lado dos
                    filmes enquanto a sala estiver <b>ativa</b>.
                  </>
                ) : (
                  <>
                    Entra como um card ao lado dos filmes no catálogo enquanto
                    esta sala estiver <b>ativa</b>. Cole a URL de uma imagem
                    vertical (proporção 2:3 fica melhor).
                  </>
                )}
              </p>
            </div>
          </div>
        )}
        {trailerPreview && (
          <div className="admin-trailer-preview">
            <iframe
              key={trailerPreview}
              src={`https://www.youtube.com/embed/${trailerPreview}`}
              title="Prévia do trailer do telão"
              allow="accelerometer; encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        )}
      </div>

      <div className="admin-map-head">
        <div>
          <span className="section-kicker">ORDEM DAS POLTRONAS</span>
          <h3>Arraste as fileiras para reordenar</h3>
        </div>
        <p className="admin-hint">
          <b>Arraste</b> a fileira (ou use ↑↓) para mudar a ordem — o topo fica mais perto da tela.
          <b> Shift+clique</b> alterna VIP nos modos Bloquear e Adicionar/remover.
        </p>
      </div>

      <div className="admin-mode-bar" role="group" aria-label="Modo de edição das poltronas">
        <span>MODO</span>
        <button
          type="button"
          className={`admin-mode-btn${mode === 'block' ? ' on' : ''}`}
          aria-pressed={mode === 'block'}
          onClick={() => setMode('block')}
        >
          Bloquear poltrona
        </button>
        <button
          type="button"
          className={`admin-mode-btn${mode === 'grid' ? ' on' : ''}`}
          aria-pressed={mode === 'grid'}
          onClick={() => setMode('grid')}
        >
          Adicionar / remover
        </button>
        <button
          type="button"
          className={`admin-mode-btn${mode === 'stair' ? ' on' : ''}`}
          aria-pressed={mode === 'stair'}
          onClick={() => setMode('stair')}
        >
          Adicionar escada
        </button>
        <p className="admin-hint">
          {mode === 'block'
            ? 'Clique numa poltrona para marcá-la indisponível (clique de novo para liberar).'
            : mode === 'grid'
              ? 'Clique numa poltrona para REMOVÊ-la da sala. Clique no + de uma célula vazia para ADICIONAR poltrona naquele lugar.'
              : 'Clique num espaço para virar ESCADA (clique de novo para tirar). Só aquele espaço muda — a coluna inteira não.'}
        </p>
      </div>

      <div className={`admin-seat-grid mode-${mode}`}>
        <div className="admin-screen-label">TELA ↑</div>
        {draft.layout.rows.map((row, rowIndex) => (
          <div
            key={`${row.label}-${rowIndex}`}
            className={[
              'admin-row',
              row.aisle && 'aisle',
              overIndex === rowIndex && 'drag-over',
              dragIndex === rowIndex && 'dragging',
            ].filter(Boolean).join(' ')}
            draggable
            onDragStart={() => onDragState(rowIndex, null)}
            onDragOver={e => { e.preventDefault(); onDragState(dragIndex, rowIndex) }}
            onDrop={() => {
              if (dragIndex !== null && dragIndex !== rowIndex) onMoveRow(dragIndex, rowIndex)
              onDragState(null, null)
            }}
            onDragEnd={() => onDragState(null, null)}
          >
            <span className="admin-row-grip" title="Arraste para reordenar"><GripVertical size={14} /></span>
            <span className="admin-row-label">{row.label || '·'}</span>
            <div className="admin-row-seats">
              {row.aisle ? (
                <span className="admin-row-aisle">corredor</span>
              ) : mode === 'stair' ? (
                /* Modo escada: clicar num espaço alterna SÓ AQUELA célula
                   (fileira × coluna) — mesma pintura que o piso 3D e o
                   mapa 2D desenham. Poltrona na célula continua poltrona:
                   se a escada já estava, o assento fica em cima da faixa. */
                Array.from({ length: MAP_COLUMNS }, (_, index) => index + 1).map(column => {
                  const isStair = (stairByRow[rowIndex] ?? new Set<number>()).has(column)
                  const seat = row.seats.find(candidate => candidate.mapColumn === column)
                  if (seat) {
                    return (
                      <AdminSeatDot
                        key={seat.mapColumn}
                        seat={seat}
                        stair={isStair}
                        title={
                          `${row.label}${String(seat.number).padStart(2, '0')} — clique para ` +
                          (isStair ? 'tirar a escada de baixo desta poltrona' : 'por escada neste espaço')
                        }
                        onClick={() => onToggleStair(rowIndex, column)}
                      />
                    )
                  }
                  return (
                    <button
                      key={`stair-${column}`}
                      type="button"
                      className={`admin-seat-slot${isStair ? ' is-stair' : ''}`}
                      style={{ gridColumn: column }}
                      title={
                        `Espaço coluna ${column} da fileira ${row.label} — clique para ` +
                        (isStair ? 'tirar a escada' : 'transformar em escada')
                      }
                      onClick={() => onToggleStair(rowIndex, column)}
                    />
                  )
                })
              ) : mode === 'grid' ? (
                /* Modo grade: as23 colunas viram slots — poltrona existente
                   remove, célula vazia (com +) adiciona naquele lugar. */
                Array.from({ length: MAP_COLUMNS }, (_, index) => index + 1).map(column => {
                  const seatIndex = row.seats.findIndex(seat => seat.mapColumn === column)
                  if (seatIndex < 0) {
                    return (
                      <button
                        key={`slot-${column}`}
                        type="button"
                        className="admin-seat-slot"
                        style={{ gridColumn: column }}
                        title={`Adicionar poltrona na coluna ${column} da fileira ${row.label}`}
                        onClick={() => onAddSeat(rowIndex, column)}
                      >
                        +
                      </button>
                    )
                  }
                  const seat = row.seats[seatIndex]
                  return (
                    <AdminSeatDot
                      key={seat.mapColumn}
                      seat={seat}
                      title={
                        `${row.label}${String(seat.number).padStart(2, '0')} — clique para remover da sala` +
                        ' · shift+clique alterna VIP'
                      }
                      onClick={event =>
                        event.shiftKey
                          ? onToggleSeat(rowIndex, seatIndex, true)
                          : onRemoveSeat(rowIndex, column)
                      }
                    />
                  )
                })
              ) : (
                row.seats.map((seat, seatIndex) => (
                  <AdminSeatDot
                    key={seat.mapColumn}
                    seat={seat}
                    title={
                      `${row.label}${String(seat.number).padStart(2, '0')} — ` +
                      (seat.occupied ? 'indisponível (clique para liberar)' : 'disponível (clique para bloquear)') +
                      ' · shift+clique alterna VIP'
                    }
                    onClick={event => onToggleSeat(rowIndex, seatIndex, event.shiftKey)}
                  />
                ))
              )}
            </div>
            <span className="admin-row-count">{row.seats.length || '—'}</span>
            <span className="admin-row-move">
              <button
                type="button"
                aria-label={`Mover fileira ${row.label || 'corredor'} para cima`}
                disabled={rowIndex === 0}
                onClick={() => onMoveRow(rowIndex, rowIndex - 1)}
              >
                <ChevronUp size={13} />
              </button>
              <button
                type="button"
                aria-label={`Mover fileira ${row.label || 'corredor'} para baixo`}
                disabled={rowIndex === draft.layout.rows.length - 1}
                onClick={() => onMoveRow(rowIndex, rowIndex + 1)}
              >
                <ChevronDown size={13} />
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
