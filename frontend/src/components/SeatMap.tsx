import { useState } from 'react'
import { AISLE_ROW, ROWS, SEATS, type Seat } from '../data/seats'
import { useCinemaStore } from '../store/useCinemaStore'

/** Ordem de exibição: fundo (O) no topo, fileira A embaixo, encostada na tela */
const DISPLAY_ROWS = [...ROWS].reverse()

/** Assentos agrupados por fileira, já ordenados por `mapColumn`. */
const SEATS_BY_ROW = new Map<string, Seat[]>()
for (const seat of SEATS) {
  const list = SEATS_BY_ROW.get(seat.row)
  if (list) list.push(seat)
  else SEATS_BY_ROW.set(seat.row, [seat])
}

const KIND_LABEL: Record<Seat['kind'], string> = {
  standard: 'Padrão',
  wheelchair: 'Acessível (cadeirante)',
  companion: 'Acompanhante',
}

const label = (seat: Seat) =>
  `${seat.id} • ${seat.category === 'vip' ? 'VIP' : KIND_LABEL[seat.kind]}${seat.occupied ? ' • Indisponível' : ''}`

function SeatButton({ seat, chosen, numbers, onSelect }: { seat: Seat; chosen: boolean; numbers: boolean; onSelect: (id: string) => void }) {
  let content = ''
  if (seat.occupied) content = '✕'
  else if (numbers) content = String(seat.number)
  else if (seat.kind === 'wheelchair') content = '♿︎'
  else if (seat.kind === 'companion') content = 'A'

  const cls = [
    'seat-dot',
    seat.occupied && 'occupied',
    chosen && 'chosen',
    seat.category === 'vip' && 'vip',
    seat.kind === 'wheelchair' && 'wheelchair',
    seat.kind === 'companion' && 'companion',
  ].filter(Boolean).join(' ')

  return (
    <button
      type="button"
      className={cls}
      /* Coluna 1 do grid é o rótulo da fileira, então o deslocamos em +1 */
      style={{ gridColumn: seat.mapColumn + 1 }}
      title={label(seat)}
      aria-label={label(seat)}
      disabled={seat.occupied}
      aria-pressed={chosen}
      onClick={() => onSelect(seat.id)}
    >
      {content}
    </button>
  )
}

export default function SeatMap() {
  const selected = useCinemaStore(s => s.selected)
  const setSelected = useCinemaStore(s => s.setSelected)
  const [numbers, setNumbers] = useState(false)

  return (
    <div className="map-wrap">
      <div className="map-toolbar">
        <div className="numbering-toggle">
          <span>Exibir Numeração</span>
          <button
            type="button"
            role="switch"
            aria-checked={numbers}
            aria-label="Exibir numeração dos assentos"
            className={`switch${numbers ? ' on' : ''}`}
            onClick={() => setNumbers(v => !v)}
          >
            <i />
          </button>
        </div>
      </div>

      <div className="seat-grid">
        {DISPLAY_ROWS.map(row => row === AISLE_ROW ? (
          /* Fileira vazia: o corredor entre C e B (sem poltronas) */
          <div className="seat-row aisle" key="aisle" aria-hidden="true">
            <span className="row-label" />
            <i />
          </div>
        ) : (
          <div className="seat-row" key={row}>
            <span className="row-label">{row}</span>
            {(SEATS_BY_ROW.get(row) ?? []).map(seat => (
              <SeatButton key={seat.id} seat={seat} chosen={selected === seat.id} numbers={numbers} onSelect={setSelected} />
            ))}
          </div>
        ))}
      </div>

      <div className="map-screen"><span>TELA</span></div>

      <div className="map-legend">
        <span><i className="dot available"/> Disponível</span>
        <span><i className="dot occupied"/> Indisponível</span>
        <span><i className="dot chosen"/> Selecionado</span>
        <span><i className="dot vip"/> VIP</span>
        <span><i className="dot wheelchair"/> Acessível</span>
      </div>
    </div>
  )
}
