import { useMemo, useState } from 'react'
import { type Seat } from '../data/seats'
import { useCinemaStore } from '../store/useCinemaStore'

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
  const rows = useCinemaStore(s => s.layout.rows)
  const seats = useCinemaStore(s => s.seats)
  const [numbers, setNumbers] = useState(false)

  /* Ordem de exibição: fundo (última fileira do layout) no topo, fileira da
     frente embaixo, encostada na tela. */
  const displayRows = useMemo(() => [...rows].reverse(), [rows])

  /* Assentos agrupados por fileira da sala ativa, já ordenados por coluna. */
  const seatsByRow = useMemo(() => {
    const map = new Map<string, Seat[]>()
    for (const seat of seats) {
      const list = map.get(seat.row)
      if (list) list.push(seat)
      else map.set(seat.row, [seat])
    }
    for (const list of map.values()) list.sort((a, b) => a.mapColumn - b.mapColumn)
    return map
  }, [seats])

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
        {displayRows.map((row, index) => row.aisle ? (
          /* Fileira de corredor: sem poltronas, só a faixa tracejada */
          <div className="seat-row aisle" key={`aisle-${index}`} aria-hidden="true">
            <span className="row-label" />
            <i />
          </div>
        ) : (
          <div className="seat-row" key={`${row.label}-${index}`}>
            <span className="row-label">{row.label}</span>
            {(seatsByRow.get(row.label) ?? []).map(seat => (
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
