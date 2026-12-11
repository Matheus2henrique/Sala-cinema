import { Html } from '@react-three/drei'
import { MOVIES, getMovie } from '../data/movies'
import { useCinemaStore } from '../store/useCinemaStore'
import { cinemaConfig } from '../three/config/cinemaConfig'

/**
 * Trailer rodando no telão do cinema.
 *
 * O vídeo do YouTube não pode virar textura WebGL (o canvas seria bloqueado
 * por CORS ao desenhar um domínio estrangeiro), então o player entra como
 * um `<iframe>` projetado no3D pelo `Html` do drei em modo `transform`: o
 * CSS3D encaixa o iframe exatamente no plano da tela, com a mesma
 * perspectiva da câmera — tanto na vista de cima quanto da poltrona.
 *
 * O componente monta junto com a sala (etapa de assentos), então o trailer
 * já começa a rodar assim que o usuário entra na página de assentos, mesmo
 * sem ter escolhido nenhuma poltrona.
 */

/* Medidas do plano da tela: vêm da configuração da sala para o iframe
   cobrir exatamente o mesmo retângulo do telão3D. */
const SCREEN_WIDTH = cinemaConfig.room.screenSize.width
const SCREEN_HEIGHT = cinemaConfig.room.screenSize.height
/* Tamanho do iframe em pixels de layout. 1000 px passa da largura máxima
   que a tela desenha no quadro, então o vídeo fica nítido mesmo na vista
   da poltrona. */
const CSS_WIDTH = 1000
const CSS_HEIGHT = Math.round((CSS_WIDTH * SCREEN_HEIGHT) / SCREEN_WIDTH)
/* No modo `transform` o drei renderiza o conteúdo com
   `tamanho_mundo = pixels × distanceFactor / 400`, então este é o fator
   que casa os 1000 px com os 13,4 m da tela. */
const DISTANCE_FACTOR = (400 * SCREEN_WIDTH) / CSS_WIDTH

export default function ScreenTrailer() {
  const movieId = useCinemaStore((s) => s.movieId)
  const movie = getMovie(movieId) ?? MOVIES[0]
  /* Sala ativa definida no painel admin: o trailer do telão é o da sala;
     sem trailer configurado, vale o do filme em exibição. */
  const roomTrailer = useCinemaStore((s) => s.trailerYoutubeId)
  const youtubeId = roomTrailer ?? movie.trailer.youtubeId
  const start = roomTrailer ? undefined : movie.trailer.start

  /* autoplay=1: começa a rodar ao entrar na etapa de assentos, mesmo sem
     poltrona escolhida. mute=1 é proposital: navegadores bloqueiam autoplay
     COM som sem interação anterior, mas autoplay mudo é sempre liberado —
     assim o telão nunca fica parado. Os controles ficam visíveis para quem
     quiser ligar o som. loop+playlist repete o trailer enquanto o usuário
     escolhe o assento. */
  const src =
    `https://www.youtube.com/embed/${youtubeId}` +
    '?autoplay=1&mute=1&controls=1&rel=0&playsinline=1' +
    '&modestbranding=1&iv_load_policy=3' +
    `&loop=1&playlist=${youtubeId}` +
    (start ? `&start=${start}` : '')

  const { x, y, z } = cinemaConfig.room.screenPosition
  return (
    <Html position={[x, y, z]} transform distanceFactor={DISTANCE_FACTOR}>
      <div style={{ width: CSS_WIDTH, height: CSS_HEIGHT, background: '#000' }}>
        <iframe
          key={youtubeId}
          src={src}
          title={`Trailer — ${movie.title}`}
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
          style={{ display: 'block', width: '100%', height: '100%', border: 0 }}
        />
      </div>
    </Html>
  )
}
