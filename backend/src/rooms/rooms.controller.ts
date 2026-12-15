import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { RoomsService, type CreateRoomDto, type UpdateRoomDto } from './rooms.service';

/** CRUD de salas do painel admin e da bilheteria. Prefixo global: `/api`. */
@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  findAll() {
    return this.rooms.findAll();
  }

  /** Sala ativa: é dela que o frontend da bilheteria pega layout e trailer. */
  @Get('active')
  findActive() {
    return this.rooms.findActive();
  }

  @Post()
  create(@Body() dto: CreateRoomDto) {
    return this.rooms.create(dto);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateRoomDto) {
    return this.rooms.update(id, dto);
  }

  /** Deixa esta sala como única ativa (desativa as demais). */
  @Post(':id/activate')
  @HttpCode(200)
  activate(@Param('id') id: string) {
    return this.rooms.activate(id);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.rooms.remove(id);
  }
}
