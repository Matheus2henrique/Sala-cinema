import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Ordem e composição das poltronas de uma sala — mesmo formato que o painel
 * admin do frontend edita e envia.
 *
 * `rows` é a ordem da frente (tela) para o fundo: `rows[0]` fica mais perto
 * do telão e alimenta direto o `rowIndex` do mapa 2D/3D do cliente.
 */
export type SeatLayoutSeat = {
  number: number;
  mapColumn: number;
  category: 'standard' | 'vip';
  kind: 'standard' | 'wheelchair' | 'companion';
  occupied: boolean;
};

export type SeatLayoutRow = {
  label: string;
  aisle: boolean;
  seats: SeatLayoutSeat[];
};

export type SeatLayout = { rows: SeatLayoutRow[] };

const CATEGORIES = ['standard', 'vip'] as const;
const KINDS = ['standard', 'wheelchair', 'companion'] as const;
const MAX_ROWS = 40;
const MAX_SEATS_PER_ROW = 100;

/** Cinema usado quando o admin cria uma sala sem indicar cinema. */
const DEFAULT_CINEMA = {
  name: 'CineVista — Shopping Central',
  address: 'Brasília • Shopping Central',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isInt = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

/** Valida o JSON do layout; lança `BadRequestException` com o motivo. */
function assertSeatLayout(value: unknown): asserts value is SeatLayout {
  if (!isRecord(value) || !Array.isArray(value.rows)) {
    throw new BadRequestException('seatLayout inválido: esperado { rows: [...] }');
  }
  if (value.rows.length === 0 || value.rows.length > MAX_ROWS) {
    throw new BadRequestException(
      `seatLayout precisa ter entre 1 e ${MAX_ROWS} fileiras`,
    );
  }

  for (const [index, row] of value.rows.entries()) {
    if (!isRecord(row) || typeof row.label !== 'string' || typeof row.aisle !== 'boolean') {
      throw new BadRequestException(`seatLayout.rows[${index}] inválido`);
    }
    if (!Array.isArray(row.seats)) {
      throw new BadRequestException(`seatLayout.rows[${index}].seats inválido`);
    }
    if (row.seats.length > MAX_SEATS_PER_ROW) {
      throw new BadRequestException(
        `seatLayout.rows[${index}] tem mais de ${MAX_SEATS_PER_ROW} poltronas`,
      );
    }
    if (row.aisle && row.seats.length > 0) {
      throw new BadRequestException(
        `seatLayout.rows[${index}]: fileira de corredor não pode ter poltronas`,
      );
    }

    for (const [seatIndex, seat] of row.seats.entries()) {
      if (
        !isRecord(seat) ||
        !isInt(seat.number) ||
        !isInt(seat.mapColumn) ||
        typeof seat.occupied !== 'boolean' ||
        !CATEGORIES.includes(seat.category as never) ||
        !KINDS.includes(seat.kind as never)
      ) {
        throw new BadRequestException(
          `seatLayout.rows[${index}].seats[${seatIndex}] inválido`,
        );
      }
    }
  }
}

export type CreateRoomDto = {
  name: string;
  trailerYoutubeId?: string | null;
  /** URL do pôster que aparece no catálogo enquanto a sala estiver ativa. */
  posterUrl?: string | null;
  seatLayout?: unknown;
};

export type UpdateRoomDto = Partial<CreateRoomDto>;

@Injectable()
export class RoomsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll() {
    return this.prisma.room.findMany({ orderBy: { name: 'asc' } });
  }

  /** Sala ativa usada pelo frontend da bilheteria. */
  findActive() {
    return this.prisma.room.findFirst({ where: { isActive: true } });
  }

  async create(dto: CreateRoomDto) {
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException('name é obrigatório');
    if (dto.seatLayout !== undefined && dto.seatLayout !== null) {
      assertSeatLayout(dto.seatLayout);
    }
    /* Valida a URL antes de tocar no banco (lança 400 se for lixo). */
    const posterUrl = normalizePoster(dto.posterUrl);

    /* O cinema é fixo para o admin: quem cria a sala não informa cinema. */
    const cinema =
      (await this.prisma.cinema.findFirst({ where: { name: DEFAULT_CINEMA.name } })) ??
      (await this.prisma.cinema.create({ data: DEFAULT_CINEMA }));

    return this.prisma.room.create({
      data: {
        name,
        cinemaId: cinema.id,
        trailerYoutubeId: normalizeTrailer(dto.trailerYoutubeId),
        posterUrl,
        seatLayout:
          dto.seatLayout == null
            ? Prisma.JsonNull
            : (dto.seatLayout as Prisma.InputJsonValue),
      },
    });
  }

  async update(id: string, dto: UpdateRoomDto) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Sala não encontrada');

    if (dto.name !== undefined && !dto.name.trim()) {
      throw new BadRequestException('name não pode ser vazio');
    }
    if (dto.seatLayout !== undefined && dto.seatLayout !== null) {
      assertSeatLayout(dto.seatLayout);
    }
    /* `undefined` = não mexe no pôster; string = valida e grava ('' limpa). */
    const posterUrl =
      dto.posterUrl === undefined ? undefined : normalizePoster(dto.posterUrl);

    return this.prisma.room.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.trailerYoutubeId !== undefined
          ? { trailerYoutubeId: normalizeTrailer(dto.trailerYoutubeId) }
          : {}),
        ...(posterUrl !== undefined ? { posterUrl } : {}),
        ...(dto.seatLayout !== undefined
          ? {
              seatLayout:
                dto.seatLayout == null
                  ? Prisma.JsonNull
                  : (dto.seatLayout as Prisma.InputJsonValue),
            }
          : {}),
      },
    });
  }

  /**
   * Só uma sala pode estar ativa por vez: desativa todas e ativa a indicada,
   * na mesma transação.
   */
  async activate(id: string) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Sala não encontrada');

    await this.prisma.$transaction([
      this.prisma.room.updateMany({ data: { isActive: false } }),
      this.prisma.room.update({ where: { id }, data: { isActive: true } }),
    ]);

    return this.prisma.room.findUnique({ where: { id } });
  }

  async remove(id: string) {
    const room = await this.prisma.room.findUnique({ where: { id } });
    if (!room) throw new NotFoundException('Sala não encontrada');

    try {
      await this.prisma.room.delete({ where: { id } });
    } catch (error) {
      /* FK com Session/Seat: a sala ainda está em uso por uma sessão. */
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new BadRequestException(
          'Não foi possível excluir: a sala tem sessões ou reservas vinculadas',
        );
      }
      throw error;
    }

    return { id, deleted: true };
  }
}

/**
 * Guarda apenas o ID do YouTube (11 caracteres): aceita URL completa
 * (`watch?v=`, `youtu.be/`, `/embed/`, `/shorts/`, `/live/`) ou o ID puro.
 * String vazia vira `null` (a sala fica sem trailer próprio).
 */
function normalizeTrailer(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const fromUrl = trimmed.match(
    /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/,
  );
  if (fromUrl) return fromUrl[1];
  /* ID puro (11 caracteres) ou texto já pronto vêm como estão. */
  return trimmed;
}

/**
 * Aceita URL absoluta (`https://…`), protocolo-relativa (`//…`), caminho
 * local (`/…`, `./…`) ou data URI de imagem. String vazia vira `null`
 * (o catálogo volta aos pôsteres padrão dos filmes).
 */
function normalizePoster(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  if (trimmed === '') return null;
  if (/^(https?:\/\/|\/\/|\/|\.\/|data:image\/)/i.test(trimmed)) {
    return trimmed;
  }
  throw new BadRequestException(
    'posterUrl deve ser uma URL de imagem (https://… ou /caminho.jpg)',
  );
}