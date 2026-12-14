import { ChevronRight, Clock3, Film, MapPin } from 'lucide-react'
import Poster from './Poster'
import { MOVIES } from '../data/movies'
import { useCinemaStore } from '../store/useCinemaStore'

export default function MovieCatalog() {
  const selectMovie = useCinemaStore((s) => s.selectMovie)
  /* Sala ativa com pôster definido no painel admin (`#/admin`). */
  const posterUrl = useCinemaStore((s) => s.posterUrl)
  const roomName = useCinemaStore((s) => s.roomName)

  /* A sala não tem filme próprio: ao escolher, cai no título em cartaz. */
  const featured = MOVIES[0]

  return (
    <>
      <div className="breadcrumb">
        <strong>Filmes</strong>
        <ChevronRight size={13} />
        <span> catálogo em cartaz </span>
      </div>

      <div className="heading-row">
        <div>
          <div className="eyebrow">
            RESERVA DE INGRESSOS <span className="eyebrow-line" />
          </div>
          <h1>
            Escolha seu <em>filme.</em>
          </h1>
          <p className="subtitle">Selecione o título da noite para ver a sessão e escolher sua poltrona.</p>
        </div>
        <div className="step-pill">
          <span className="step-number">01</span>
          <span>DE 02 · CATÁLOGO</span>
        </div>
      </div>

      <div className="catalog-grid">
        {posterUrl && (
          <button
            key="sala-ativa"
            className="movie-card room-card"
            onClick={() => selectMovie(featured.id)}
          >
            <div className="movie-card-poster">
              <Poster src={posterUrl} title={roomName ?? 'Sala ativa'} />
              <span className="movie-badge">SALA ATIVA</span>
            </div>
            <div className="movie-card-info">
              <div className="movie-card-kicker">
                <Film size={12} /> EM CARTAZ AGORA
              </div>
              <h2>{roomName ?? 'Sessão especial'}</h2>
              <p className="movie-card-genre">
                <MapPin size={12} /> Auditório em operação
              </p>
              <p className="movie-card-synopsis">
                Veja a experiência de cada poltrona antes de reservar: perspectiva
                3D da tela, mapa da sala e melhores lugares.
              </p>
              <div className="movie-card-footer">
                <span className="movie-card-session">
                  <Clock3 size={12} /> Hoje, {featured.session.time} · {featured.session.format}
                </span>
                <span className="movie-card-cta">
                  Escolher poltrona <ChevronRight size={14} />
                </span>
              </div>
            </div>
          </button>
        )}

        {MOVIES.map((movie) => (
          <button key={movie.id} className="movie-card" onClick={() => selectMovie(movie.id)}>
            <div className="movie-card-poster">
              <Poster src={movie.poster} title={movie.title} />
              <span className="movie-badge">EM EXIBIÇÃO</span>
            </div>
            <div className="movie-card-info">
              <div className="movie-card-kicker">
                <Clock3 size={12} /> {movie.duration} <b>•</b> {movie.age}
              </div>
              <h2>{movie.title}</h2>
              <p className="movie-card-genre">
                <Film size={12} /> {movie.genre}
              </p>
              <p className="movie-card-synopsis">{movie.synopsis}</p>
              <div className="movie-card-footer">
                <span className="movie-card-session">
                  <MapPin size={12} /> Hoje, {movie.session.time} · {movie.session.room} · {movie.session.format}
                </span>
                <span className="movie-card-cta">
                  Escolher poltrona <ChevronRight size={14} />
                </span>
              </div>
            </div>
          </button>
        ))}
      </div>
    </>
  )
}
