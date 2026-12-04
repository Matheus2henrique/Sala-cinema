import { useState } from 'react'

type Props = { src: string; title: string }

export default function Poster({ src, title }: Props) {
  const [failed, setFailed] = useState(false)
  const initials = title
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

  return (
    <div className="poster-img">
      {failed ? (
        <div className="poster-fallback">
          <span>{initials}</span>
          <small>{title}</small>
        </div>
      ) : (
        <img src={src} alt={`Pôster ${title}`} onError={() => setFailed(true)} loading="lazy" />
      )}
    </div>
  )
}
