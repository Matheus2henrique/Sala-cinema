/**
 * Loader singleton da YouTube IFrame Player API.
 *
 * Por que existe: o `<iframe>` do YouTube embutido é "burro" — depois de
 * montado, a página não consegue mandar tocar, pausar, dar seek nem trocar o
 * mudo. A IFrame API expõe um `YT.Player` comandável por `postMessage`,
 * que é o que permite ao CineVista ligar o som do telão por um botão nosso
 * (Solução B) em vez de exigir clique dentro do vídeo.
 *
 * O script é injetado uma única vez (promessa cacheada); se o download
 * falhar ou estourar o timeout, a promessa rejeita e é esquecida, para que a
 * próxima tentativa (novo mount do componente) possa tentar de novo.
 */

/** Superfície mínima do player que o projeto usa. */
export type YTPlayer = {
  mute(): void
  unMute(): void
  isMuted(): boolean
  playVideo(): void
  pauseVideo(): void
  loadVideoById(videoId: string, startSeconds?: number): void
  destroy(): void
}

/** `data` do `onStateChange` (1 = tocando, 2 = pausado, 0 = fim…). */
type PlayerEvent = { target: YTPlayer; data?: number }

type PlayerOptions = {
  width?: number | string
  height?: number | string
  videoId?: string
  playerVars?: Record<string, string | number>
  events?: Record<string, (event: PlayerEvent) => void>
}

export type YTNamespace = {
  Player: new (target: HTMLElement | string, options?: PlayerOptions) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

let apiPromise: Promise<YTNamespace> | null = null

/** Resolve quando `window.YT.Player` estiver pronto; rejeita no timeout/erro. */
export function ensureYouTubeApi(timeoutMs = 8000): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (apiPromise) return apiPromise

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error('YouTube IFrame API: timeout')),
      timeoutMs,
    )
    const finish = () => {
      window.clearTimeout(timer)
      resolve(window.YT as YTNamespace)
    }

    /* O script chama este callback global quando termina de carregar. */
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      finish()
    }

    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.async = true
    script.onerror = () => {
      window.clearTimeout(timer)
      reject(new Error('YouTube IFrame API: falha ao carregar o script'))
    }
    document.head.appendChild(script)
  })

  /* Em caso de falha, limpa a promesse para permitir nova tentativa. */
  apiPromise.catch(() => {
    apiPromise = null
  })

  return apiPromise
}
