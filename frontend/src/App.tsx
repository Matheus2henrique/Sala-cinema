import { useEffect, useMemo, useState } from 'react'
import { Armchair, ArrowLeft, ChevronRight, Clock3, Film, Info, MapPin, Monitor, Move3D, Ticket, Users } from 'lucide-react'
import CinemaScene from './components/CinemaScene'
import SeatMap from './components/SeatMap'
import MovieCatalog from './components/MovieCatalog'
import AdminPanel from './components/AdminPanel'
import Poster from './components/Poster'
import { getMovie, MOVIES } from './data/movies'
import { getSeatScreenDistance } from './three/utils/rowGeometry'
import { useCinemaStore } from './store/useCinemaStore'

export default function App() {
  const step = useCinemaStore(s=>s.step)
  const movieId = useCinemaStore(s=>s.movieId)
  const setStep = useCinemaStore(s=>s.setStep)
  const movie = useMemo(()=>getMovie(movieId) ?? MOVIES[0],[movieId])
  const selectedId = useCinemaStore(s=>s.selected)
  /* Sala ativa definida no painel admin (rota secreta `#/admin`). */
  const seats = useCinemaStore(s=>s.seats)
  const roomName = useCinemaStore(s=>s.roomName)
  const loadActiveRoom = useCinemaStore(s=>s.loadActiveRoom)
  const [isAdmin, setIsAdmin] = useState(()=>window.location.hash === '#/admin')
  useEffect(()=>{
    const onHash = ()=>setIsAdmin(window.location.hash === '#/admin')
    window.addEventListener('hashchange', onHash)
    return ()=>window.removeEventListener('hashchange', onHash)
  },[])
  /* Boot: aplica layout e trailer da sala ativa quando o backend está no ar. */
  useEffect(()=>{ void loadActiveRoom() },[loadActiveRoom])
  /* null = nenhuma poltrona escolhida: a prévia fica na vista de cima e o
     card de resumo aguarda o primeiro clique no mapa. */
  const seat = useMemo(()=>selectedId ? seats.find(s=>s.id===selectedId) ?? null : null,[selectedId,seats])
  const distance = seat ? getSeatScreenDistance(seat) : 0
  const angle = seat ? Math.abs(Math.atan2(seat.x, Math.abs(seat.z+10.58))*180/Math.PI) : 0
  const price = seat?.category==='vip' ? 48 : 35
  if(isAdmin) return <AdminPanel/>
  return <main className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark"><Film size={19}/></div><span>CINE<span className="brand-accent">VISTA</span></span><span className="brand-tag">EXPERIÊNCIA IMERSIVA</span></div><div className="top-meta"><span><MapPin size={14}/> Brasília • Shopping Central</span><span className="divider-v"/><span><Clock3 size={14}/> Hoje, 20:30</span><div className="avatar">M</div></div></header>
    <section className="content">
      {step==='catalogo' ? <MovieCatalog/> : <>
      <div className="breadcrumb"><button className="back-link" onClick={()=>setStep('catalogo')}><ArrowLeft size={13}/> Filmes</button><ChevronRight size={13}/><span> sessões </span><ChevronRight size={13}/><strong>Escolha seu assento</strong></div>
      <div className="heading-row"><div><div className="eyebrow">RESERVA DE INGRESSOS <span className="eyebrow-line"/></div><h1>Escolha seu <em>lugar.</em></h1><p className="subtitle">Veja a experiência de cada poltrona antes de reservar.</p></div><div className="step-pill"><span className="step-number">02</span><span>DE 02 · ASSENTOS</span></div></div>
      <div className="movie-strip"><div className="strip-poster"><Poster src={movie.poster} title={movie.title}/></div><div className="movie-info"><div className="movie-kicker">EM EXIBIÇÃO</div><h2>{movie.title}</h2><p>{movie.genre} <b>•</b> {movie.duration} <b>•</b> {movie.age}</p></div><div className="movie-session"><span>SESSÃO SELECIONADA</span><strong>{movie.session.time}</strong><small>{roomName ?? movie.session.room} · {movie.session.format}</small></div></div>
      <div className="workspace"><section className="preview-panel"><div className="panel-head"><div><span className="section-kicker">01 / PRÉ-VISUALIZAÇÃO</span><h3>Sua visão da tela</h3></div><div className="live-pill"><span/> VISÃO 3D AO VIVO</div></div><CinemaScene/><div className="preview-caption"><div className="caption-icon"><Move3D size={16}/></div><div><strong>{seat?`Perspectiva da poltrona ${selectedId}`:'Vista geral da sala'}</strong><span>{seat?'A câmera acompanha a posição do assento selecionado.':'Arraste para girar a sala e ver as poltronas de frente. Escolha um assento para a câmera descer até ele.'}</span></div><div className="smooth-tag">{seat?'TRANSIÇÃO SUAVE':'VISÃO DE CIMA'}</div></div><div className="metrics"><div className="metric"><span>DISTÂNCIA DA TELA</span><strong>{seat?`${distance.toFixed(1)} `:'—'}{seat&&<small>m</small>}</strong><div className="metric-track"><i style={{width:`${seat?Math.min(distance/22*100,100):0}%`}}/></div></div><div className="metric"><span>ÂNGULO LATERAL</span><strong>{seat?angle.toFixed(0):'—'}{seat&&<small>°</small>}</strong><div className="metric-track"><i style={{width:`${seat?Math.min(angle/55*100,100):0}%`}}/></div></div><div className="metric"><span>POSIÇÃO</span><strong>{seat?seat.row:'—'}{seat&&<small> · {seat.number}</small>}</strong><div className="metric-note">{seat?(angle<12?'Central':angle<28?'Levemente lateral':'Lateral'):'Escolha um assento'}</div></div></div></section>
      <aside className="selection-panel"><div className="panel-head"><div><span className="section-kicker">02 / MAPA DA SALA</span><h3>Escolha seus assentos</h3></div><span className="seat-count"><Armchair size={15}/> {seats.length} lugares</span></div><p className="map-instruction">{seat?'Selecione um assento para atualizar a perspectiva 3D.':'Clique em uma poltrona do mapa para a câmera descer até ela.'}</p><SeatMap/><div className="selected-card"><div className="selected-top"><span>SEU ASSENTO</span>{seat?<span className="available-status"><i/> DISPONÍVEL</span>:<span className="waiting-status">AGUARDANDO ESCOLHA</span>}</div><div className="selected-main"><div className="selected-seat-icon"><Armchair size={22}/></div><div><strong>{selectedId??'—'}</strong><span>{seat?`${seat.category==='vip'?'Poltrona VIP':'Poltrona padrão'} · Fileira ${seat.row}`:'Nenhuma poltrona selecionada'}</span></div><b>{seat?`R$ ${price.toFixed(2).replace('.',',')}`:'R$ —'}</b></div>{seat&&<div className="selected-detail"><span><Monitor size={14}/> {distance.toFixed(1)} m da tela</span><span><Users size={14}/> {angle<12?'Central':angle<28?'Intermediária':'Lateral'}</span></div>}</div><button className="continue-button" disabled={!seat} onClick={()=>{if(!seat)return;alert(`Pré-reserva demonstrativa: ${movie.title} · poltrona ${selectedId}. A integração de reservas será implementada na próxima etapa.`)}}>Continuar para pagamento <ChevronRight size={17}/></button><div className="secure-note"><Info size={13}/> Seus assentos ficam reservados após a confirmação.</div></aside></div>
      </>}
      <footer className="footer"><span>© 2026 CINEVISTA · EXPERIÊNCIA DE CINEMA REIMAGINADA</span><span><Ticket size={13}/> Prévia demonstrativa</span></footer>
    </section>
  </main>
}
