export type Movie = {
  id: string
  title: string
  genre: string
  duration: string
  age: string
  poster: string
  synopsis: string
  session: { time: string; room: string; format: string }
  /** Trailer exibido no telão3D durante a escolha de assentos. */
  trailer: { youtubeId: string; start?: number }
}

export const MOVIES: Movie[] = [
  {
    id: 'doomsday',
    title: 'Vingadores: Doomsday',
    genre: 'Ação • Aventura • Fantasia',
    duration: '2h 45min',
    age: '14 anos',
    poster:
      'https://www.bing.com/th/id/OIP.hKGhIfuQPJR23UHs4Vy6IAHaKl?w=193&h=275&c=8&rs=1&qlt=90&o=6&pid=ImgAns&rm=2',
    synopsis:
      'Uma ameaça sem precedentes reúne os heróis restantes em uma batalha para decidir o destino do universo.',
    session: { time: '20:30', room: 'Sala 01', format: 'Legendado' },
    trailer: { youtubeId: 'OCvR-nay2K0' },
  },
  {
    id: 'duna-3',
    title: 'Duna Parte 3',
    genre: 'Ficção científica • Drama • Aventura',
    duration: '2h 50min',
    age: '14 anos',
    poster:
      'https://www.bing.com/th/id/OIF.V3CpBWDjVxdSY1J5GwPfUQ?w=193&h=241&c=8&rs=1&qlt=90&o=6&pid=ImgAns&rm=2',
    synopsis:
      'Paul Atreides enfrenta o preço do poder nas areias de Arrakis enquanto profecias e alianças entram em colapso.',
    session: { time: '21:15', room: 'Sala 02', format: 'Legendado' },
    trailer: { youtubeId: 'vRq6txB8Ifo', start: 38 },
  },
]

export const getMovie = (id: string | null) => MOVIES.find((m) => m.id === id) ?? null
