import { Html } from '@react-three/drei'
import { useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { MOVIES, getMovie } from '../data/movies'
import { useCinemaStore } from '../store/useCinemaStore'
import { cinemaConfig } from '../three/config/cinemaConfig'
import { ensureYouTubeApi, type YTPlayer } from '../three/utils/youtubeApi'

/**
 * Trailer rodando no telão do cinema.
 *
 * O vídeo do YouTube não pode virar textura WebGL (o canvas seria bloqueado
 * por CORS ao desenhar um domínio estrangeiro), então o player entra como
 * conteúdo projetado no3D pelo `Html` do drei em modo `transform`: o CSS3D
 * encaixa o player exatamente no plano da tela, com a mesma perspectiva da
 * câmera — tanto na vista de cima quanto da poltrona.
 *
 * ## Nunca há tela preta (garantia de renderização)
 * O `<iframe>` clássico (comportamento original do projeto) fica montado
 * **desde o primeiro frame** e só sai quando o player comandável confirma
 * que está **tocando** (`onStateChange` = PLAYING). Assim:
 * - API do YouTube não carrega / dá timeout → o iframe segue tocando;
 * - player cria mas o vídeo não começa → o iframe continua visível;
 * - vídeo do player dá erro → o host é removido e o iframe volta sozinho.
 *
 * ## Som do telão (Solução B)
 * O autoplay COM som é bloqueado pelos navegadores, e o clique dentro de um
 * iframe cross-origin é a única garantia absoluta — mas não a única forma:
 * quando o player assume o telão, ganhamos um **botão nosso** (desenhado no
 * canto, fora do vídeo) que chama `unMute()` dentro do próprio clique do
 * usuário. O Chrome aceita essa "interação com o domínio"; Firefox/Safari
 * podem recusar — por isso os controles do YouTube (`controls=1`) continuam
 * visíveis como garantia final.
 */

/* Medidas do plano da tela: vêm da configuração da sala para o player
   cobrir exatamente o mesmo retângulo do telão3D. */
const SCREEN_WIDTH = cinemaConfig.room.screenSize.width
const SCREEN_HEIGHT = cinemaConfig.room.screenSize.height
/* Tamanho do player em pixels de layout. 1000 px passa da largura máxima
   que a tela desenha no quadro, então o vídeo fica nítido mesmo na vista
   da poltrona. */
const CSS_WIDTH = 1000
const CSS_HEIGHT = Math.round((CSS_WIDTH * SCREEN_HEIGHT) / SCREEN_WIDTH)
/* No modo `transform` o drei renderiza o conteúdo com
   `tamanho_mundo = pixels × distanceFactor / 400`, então este é o fator
   que casa os 1000 px com os 13,4 m da tela. */
const DISTANCE_FACTOR = (400 * SCREEN_WIDTH) / CSS_WIDTH

/** Espera máxima pelo primeiro PLAYING antes de desistir do player. */
const PLAY_TIMEOUT_MS = 12000

/** Estado do trailer: `true` = o player comandável está tocando no telão. */
type Playing = boolean

export default function ScreenTrailer() {
  const movieId = useCinemaStore((s) => s.movieId)
  const movie = getMovie(movieId) ?? MOVIES[0]
  /* Sala ativa definida no painel admin: o trailer do telão é o da sala;
     sem trailer configurado, vale o do filme em exibição. */
  const roomTrailer = useCinemaStore((s) => s.trailerYoutubeId)
  const youtubeId = roomTrailer ?? movie.trailer.youtubeId
  const start = roomTrailer ? undefined : movie.trailer.start

  /* `true` só quando o player DE FATO tocou: é aí que o iframe de
     fallback sai de cena e o botão de som aparece. */
  const [playing, setPlaying] = useState<Playing>(false)
  /* Ref espelha o mudo: callbacks do player e timeouts enxergam o valor
     atual sem precisar re-renderizar o componente. */
  const mutedRef = useRef(true)
  const [muted, setMuted] = useState(true)
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YTPlayer | null>(null)

  const applyMuted = (value: boolean) => {
    mutedRef.current = value
    setMuted(value)
  }

  /* Cria (ou recria, ao troca de trailer) o player comandável ATRÁS do
     iframe de fallback, que continua tocando até o player provar que está
     rodando. O alvo do YT.Player é um div imperativo "adotado" — o
     YouTube o substitui por um iframe, o que quebraria a referência do
     React; por isso o container é do React e o host nasce/sai da mão nossa. */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    /* Troca de trailer: o iframe (key novo) assume de novo na hora. */
    setPlaying(false)

    let disposed = false
    let player: YTPlayer | null = null
    let host: HTMLElement | null = null
    let playTimer = 0

    /* Derruba o player (e o host) — usado no desistir e no cleanup. */
    const destroyPlayer = () => {
      window.clearTimeout(playTimer)
      try {
        playerRef.current?.destroy()
      } catch {
        /* já destruído */
      }
      playerRef.current = null
      player = null
      host?.remove()
      host = null
    }

    /* Desiste do player: o iframe de fallback (sempre no ar) é o telão. */
    const giveUp = () => {
      if (disposed) return
      destroyPlayer()
      setPlaying(false)
    }

    ensureYouTubeApi()
      .then((YT) => {
        if (disposed) return
        host = document.createElement('div')
        host.style.position = 'absolute'
        host.style.inset = '0'
        host.style.zIndex = '1'
        /* Transparente e sem cliques até o primeiro PLAYING: o iframe de
           fallback fica visível e utilizável por baixo enquanto o player
           carrega/bufa (senão a div invisível taparia os controles). */
        host.style.opacity = '0'
        host.style.pointerEvents = 'none'
        host.style.transition = 'opacity .25s'
        container.appendChild(host)

        playTimer = window.setTimeout(giveUp, PLAY_TIMEOUT_MS)

        player = new YT.Player(host, {
          width: CSS_WIDTH,
          height: CSS_HEIGHT,
          videoId: youtubeId,
          playerVars: {
            /* Nasce mudo (autoplay garantido); o som é decisão do botão. */
            mute: 1,
            autoplay: 1,
            /* Controles visíveis: garantia caso o navegador recuse o
               `unMute()` vindo de fora do iframe. */
            controls: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            iv_load_policy: 3,
            /* loop + playlist repetem o trailer enquanto escolhe o assento. */
            loop: 1,
            playlist: youtubeId,
            ...(start !== undefined ? { start } : {}),
          },
          events: {
            onReady: (event) => {
              if (disposed) return
              event.target.playVideo()
              /* Se o usuário já tinha ligado o som antes de trocar de
                 trailer, tenta restaurar dentro da interação vigente. */
              if (!mutedRef.current) {
                event.target.unMute()
                window.setTimeout(() => {
                  if (disposed || playerRef.current !== player) return
                  applyMuted(event.target.isMuted())
                }, 400)
              }
            },
            /* A assunção do telão só acontece com o vídeo tocando. */
            onStateChange: (event) => {
              if (disposed || event.data !== 1) return
              window.clearTimeout(playTimer)
              if (host) {
                host.style.opacity = '1'
                host.style.pointerEvents = 'auto'
              }
              setPlaying(true)
            },
            onError: () => giveUp(),
          },
        })
        playerRef.current = player
      })
      /* Falha ao carregar a API: o iframe de fallback já está no ar. */
      .catch(() => {})

    return () => {
      disposed = true
      destroyPlayer()
    }
    /* `start` acompanha o vídeo (só existe quando não há trailer de sala). */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youtubeId])

  /**
   * O botão nosso: é o clique do usuário (no DOM do CineVista, não dentro
   * do cross-origin) que destrava o áudio. Estado otimista + conferência
   * rápida de `isMuted()` para não dessincronizar se o navegador recusar.
   */
  const toggleSound = () => {
    const player = playerRef.current
    if (!player) return
    if (mutedRef.current) {
      player.unMute()
      player.playVideo()
      applyMuted(false)
      window.setTimeout(() => {
        if (playerRef.current !== player) return
        applyMuted(player.isMuted())
      }, 400)
    } else {
      player.mute()
      applyMuted(true)
    }
  }

  /* Trailer de referência: o iframe "burro" que nasce no ar e só sai
     quando o player comandável confirma que está tocando. */
  const trailerSrc =
    `https://www.youtube.com/embed/${youtubeId}` +
    '?autoplay=1&mute=1&controls=1&rel=0&playsinline=1' +
    '&modestbranding=1&iv_load_policy=3' +
    `&loop=1&playlist=${youtubeId}` +
    (start ? `&start=${start}` : '')

  const { x, y, z } = cinemaConfig.room.screenPosition
  return (
    <Html position={[x, y, z]} transform distanceFactor={DISTANCE_FACTOR}>
      <div className="trailer-frame" style={{ width: CSS_WIDTH, height: CSS_HEIGHT }}>
        {/* Container permanente: abriga o iframe (React) e o host do player
            (adotado pelo YouTube). O iframe fica até o PLAYING confirmar. */}
        <div ref={containerRef} className="trailer-host">
          {!playing && (
            <iframe
              key={youtubeId}
              src={trailerSrc}
              title={`Trailer — ${movie.title}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          )}
        </div>

        {/* Botão de som: só quando o player comandável assumiu o telão. */}
        {playing && (
          <button
            type="button"
            className={`trailer-sound-btn${muted ? '' : ' on'}`}
            aria-pressed={!muted}
            aria-label={muted ? 'Ligar o som do trailer' : 'Desligar o som do trailer'}
            title={
              muted
                ? 'Ligar o som do trailer (ou use os controles do vídeo)'
                : 'Desligar o som do trailer'
            }
            onClick={toggleSound}
          >
            {muted ? <VolumeX size={26} /> : <Volume2 size={26} />}
            <span>{muted ? 'SOM DESLIGADO' : 'SOM LIGADO'}</span>
          </button>
        )}
      </div>
    </Html>
  )
}
