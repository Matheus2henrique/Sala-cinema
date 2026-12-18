import { Html } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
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
 *
 * Há um **segundo botão** de som no canto da prévia, ao lado dos ‹ › de
 * olhar (`LookButtons`). Os dois são gatilhos do mesmo campo `soundOn` da
 * store — fonte única de verdade —, e este componente é quem o aplica ao
 * player. O `isMuted()` real é devolvido para a store depois do clique: se o
 * navegador recusar, os dois botões mostram a verdade juntos.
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
   que casa os 1000 px com os 13,4 m da tela.
   O `OVERSCAN` cresce o retângulo do vídeo ~2% além do plano da tela
   (como a sangria de um projetor): assim nenhuma micro-fresta de
   alinhamento entre o CSS3D e o WebGL deixa o plano aparecer nas bordas. */
const OVERSCAN = 1.02
const DISTANCE_FACTOR = (400 * SCREEN_WIDTH * OVERSCAN) / CSS_WIDTH

/** Espera máxima pelo primeiro PLAYING antes de desistir do player. */
const PLAY_TIMEOUT_MS = 12000

export default function ScreenTrailer() {
  const movieId = useCinemaStore((s) => s.movieId)
  const movie = getMovie(movieId) ?? MOVIES[0]
  /* Sala ativa definida no painel admin: o trailer do telão é o da sala;
     sem trailer configurado, vale o do filme em exibição. */
  const roomTrailer = useCinemaStore((s) => s.trailerYoutubeId)
  const youtubeId = roomTrailer ?? movie.trailer.youtubeId
  const start = roomTrailer ? undefined : movie.trailer.start

  /* `true` só quando o player DE FATO tocou: é aí que o iframe de fallback
     sai de cena e a pílula de som aparece no telão. Estado **local** — só o
     próprio telão precisa dele; o botão da prévia é sempre clicável e se
     vira com o caminho de comando que existir (API ou iframe). */
  const [trailerPlaying, setTrailerPlaying] = useState(false)
  /* Som pedido pelo usuário — mesma store para os dois botões. */
  const soundOn = useCinemaStore((s) => s.soundOn)
  const setSoundOn = useCinemaStore((s) => s.setSoundOn)
  const containerRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<YTPlayer | null>(null)
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  /* `true` depois do `onReady`: autoriza a conferência de `isMuted()`.
     Antes disso o player ignora `unMute()` e a checagem mentiria — faria o
     estado voltar a `false` e perder o pedido do usuário. */
  const readyRef = useRef(false)

  /* Cria (ou recria, ao troca de trailer) o player comandável ATRÁS do
     iframe de fallback, que continua tocando até o player provar que está
     rodando. O alvo do YT.Player é um div imperativo "adotado" — o
     YouTube o substitui por um iframe, o que quebraria a referência do
     React; por isso o container é do React e o host nasce/sai da mão nossa. */
  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    /* Troca de trailer: o iframe (key novo) assume de novo na hora. */
    setTrailerPlaying(false)

    let disposed = false
    let player: YTPlayer | null = null
    let host: HTMLElement | null = null
    let playTimer = 0

    /* Derruba o player (e o host) — usado no desistir e no cleanup. */
    const destroyPlayer = () => {
      window.clearTimeout(playTimer)
      readyRef.current = false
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
      setTrailerPlaying(false)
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
              readyRef.current = true
              event.target.playVideo()
              /* Nasce mudo (playerVars) — salvo pedido anterior de som: aí
                 reaplicamos, ainda na vigência da ativação, o que faz a
                 preferência sobreviver a uma troca de trailer. */
              if (useCinemaStore.getState().soundOn) {
                event.target.unMute()
                window.setTimeout(() => {
                  if (disposed || playerRef.current !== player) return
                  /* Navegador recusou: devolve a verdade para a store. */
                  if (event.target.isMuted()) setSoundOn(false)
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
              setTrailerPlaying(true)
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
   * Manda um comando ao vídeo que estiver no ar — **caminho único** dos dois
   * botões de som:
   *
   * - com o `YT.Player` comandável no ar, usa a IFrame API (dá até para
   *   conferir o estado real com `isMuted()`);
   * - senão, `postMessage` para o **iframe de fallback**, que precisa de
   *   `enablejsapi=1` na URL para ouvir. É o caminho que salva quando a API
   *   do YouTube não carrega (extensão bloqueando, timeout, vídeo com
   *   incorporação restrita) — sem ele, o botão seria um clique sem efeito.
   */
  const command = (func: 'unMute' | 'mute' | 'playVideo'): boolean => {
    const player = playerRef.current
    if (player) {
      player[func]()
      return true
    }
    const frame = frameRef.current
    if (!frame?.contentWindow) return false
    frame.contentWindow.postMessage(
      JSON.stringify({ event: 'command', func, args: [] }),
      '*',
    )
    return true
  }

  /**
   * Aplica o som pedido na store ao vídeo — **na mesma tarefa do clique**:
   * `useLayoutEffect` roda antes da pintura, ainda dentro do gesto do
   * usuário, que é o que os navegadores exigem para liberar áudio. É o clique
   * no DOM do CineVista (não dentro do cross-origin) que destrava o som.
   *
   * O `isMuted()` de volta é o juiz — e só quando a API está no ar **e
   * pronta** (`readyRef`): antes do `onReady` o player ignora `unMute()` e a
   * conferência mentiria, devolvendo `false` e perdendo o pedido. Se o
   * navegador recusar, a store volta para `false` e os dois botões mostram a
   * verdade juntos; escrever `false` de novo dispara este efeito mais uma
   * vez, que chama `mute()` (idempotente) e para — não há laço. No iframe de
   * fallback não há como consultar, então ali o estado fica otimista.
   */
  useLayoutEffect(() => {
    if (soundOn) {
      command('unMute')
      command('playVideo')
      const player = playerRef.current
      if (!player || !readyRef.current) return
      const timer = window.setTimeout(() => {
        if (playerRef.current !== player || !readyRef.current) return
        if (player.isMuted()) setSoundOn(false)
      }, 400)
      return () => window.clearTimeout(timer)
    }
    command('mute')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundOn, setSoundOn])

  /* Trás do plano da tela (a órbita da vista de cima chega lá a 180°): o
     `Html` é DOM e **ignora profundidade** — de costas, o vídeo apareceria
     espelhado flutuando sobre a sala. Some com o critério físico de quem
     está atrás do telão: a câmera passou para o outro lado do plano. A
     classe `off` é alternada direto no nó a cada frame, sem re-renderizar o
     React; o CSS faz o fade. */
  const trailerFrameRef = useRef<HTMLDivElement>(null)
  useFrame(({ camera }) => {
    trailerFrameRef.current?.classList.toggle(
      'off',
      camera.position.z < cinemaConfig.room.screenPosition.z,
    )
  })

  /* Trailer de referência: o iframe "burro" que nasce no ar e só sai
     quando o player comandável confirma que está tocando. `enablejsapi=1`
     é o que o faz ouvir os comandos por `postMessage` — é por aí que o som
     funciona mesmo quando a IFrame API do YouTube não carrega. */
  const trailerSrc =
    `https://www.youtube.com/embed/${youtubeId}` +
    '?autoplay=1&mute=1&controls=1&rel=0&playsinline=1' +
    '&modestbranding=1&iv_load_policy=3' +
    '&enablejsapi=1' +
    `&origin=${encodeURIComponent(window.location.origin)}` +
    `&loop=1&playlist=${youtubeId}` +
    (start ? `&start=${start}` : '')

  const { x, y, z } = cinemaConfig.room.screenPosition
  return (
    <Html position={[x, y, z]} transform distanceFactor={DISTANCE_FACTOR}>
      <div ref={trailerFrameRef} className="trailer-frame" style={{ width: CSS_WIDTH, height: CSS_HEIGHT }}>
        {/* Container permanente: abriga o iframe (React) e o host do player
            (adotado pelo YouTube). O iframe fica até o PLAYING confirmar. */}
        <div ref={containerRef} className="trailer-host">
          {!trailerPlaying && (
            <iframe
              key={youtubeId}
              ref={frameRef}
              src={trailerSrc}
              title={`Trailer — ${movie.title}`}
              allow="autoplay; encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              allowFullScreen
            />
          )}
        </div>

        {/* Botão de som do telão: gatilho do mesmo `soundOn` da store que o
            botão do canto da prévia. Só aparece com player comandável. */}
        {trailerPlaying && (
          <button
            type="button"
            className={`trailer-sound-btn${soundOn ? ' on' : ''}`}
            aria-pressed={soundOn}
            aria-label={soundOn ? 'Desligar o som do trailer' : 'Ligar o som do trailer'}
            title={
              soundOn
                ? 'Desligar o som do trailer'
                : 'Ligar o som do trailer (ou use os controles do vídeo)'
            }
            onClick={() => setSoundOn(!soundOn)}
          >
            {soundOn ? <Volume2 size={26} /> : <VolumeX size={26} />}
            <span>{soundOn ? 'SOM LIGADO' : 'SOM DESLIGADO'}</span>
          </button>
        )}
      </div>
    </Html>
  )
}
