import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { ZodType } from 'zod';
import { AccessService, type Level } from '../access/access.service';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { commentBodySchema, createTicketSchema, deleteTicketSchema, updateTicketSchema, type UpdateTicket } from './schemas';
import { TicketsService } from './tickets.service';

function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(result.error) });
  return result.data;
}

const address = (req: AuthedRequest): string => req.ip ?? 'unknown';
const caller = (req: AuthedRequest, level: Level) => ({ actor: req.me.user.id, name: req.me.user.name, ip: address(req), level });

@Controller('orgs/:orgId')
@UseGuards(ClientGuard, SessionGuard)
export class TicketsController {
  private readonly tickets: TicketsService;
  private readonly access: AccessService;

  constructor(@Inject(TicketsService) tickets: TicketsService, @Inject(AccessService) access: AccessService) {
    this.tickets = tickets;
    this.access = access;
  }

  /** A ticket follows the access of its space: View to read, Edit to add, change and delete tickets in it. Returns the level held, which the status rules need. */
  private async need(req: AuthedRequest, orgId: string, ticketId: number, level: Level): Promise<Level> {
    return this.access.require(req.me, orgId, 'space', await this.tickets.spaceIdOf(orgId, ticketId), level);
  }

  @Get('spaces/:spaceId/tickets')
  async list(@Param('orgId') orgId: string, @Param('spaceId', ParseIntPipe) spaceId: number, @Req() req: AuthedRequest) {
    await this.access.require(req.me, orgId, 'space', spaceId, 'view');
    return this.tickets.list(orgId, spaceId);
  }

  @Post('spaces/:spaceId/tickets')
  async create(@Param('orgId') orgId: string, @Param('spaceId', ParseIntPipe) spaceId: number, @Body() body: unknown, @Req() req: AuthedRequest) {
    const level = await this.access.require(req.me, orgId, 'space', spaceId, 'edit');
    return this.tickets.create(orgId, spaceId, parse(createTicketSchema, body), caller(req, level));
  }

  @Get('tickets/:id')
  async get(@Param('orgId') orgId: string, @Param('id', ParseIntPipe) id: number, @Req() req: AuthedRequest) {
    await this.need(req, orgId, id, 'view');
    return this.tickets.get(orgId, id);
  }

  @Patch('tickets/:id')
  async update(@Param('orgId') orgId: string, @Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() req: AuthedRequest) {
    const level = await this.need(req, orgId, id, 'edit');
    return this.tickets.update(orgId, id, parse<UpdateTicket>(updateTicketSchema as ZodType<UpdateTicket>, body), caller(req, level));
  }

  /** Comments are added and edited here, never through the ticket's update: the author and the times are the server's. */
  @Post('tickets/:id/comments')
  async addComment(@Param('orgId') orgId: string, @Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() req: AuthedRequest) {
    const level = await this.need(req, orgId, id, 'edit');
    return this.tickets.addComment(orgId, id, parse(commentBodySchema, body).content, caller(req, level));
  }

  @Patch('tickets/:id/comments/:commentId')
  async editComment(@Param('orgId') orgId: string, @Param('id', ParseIntPipe) id: number, @Param('commentId') commentId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    const level = await this.need(req, orgId, id, 'edit');
    return this.tickets.editComment(orgId, id, commentId, parse(commentBodySchema, body).content, caller(req, level));
  }

  @Delete('tickets/:id')
  @HttpCode(204)
  async remove(@Param('orgId') orgId: string, @Param('id', ParseIntPipe) id: number, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.need(req, orgId, id, 'edit');
    await this.tickets.remove(orgId, id, req.me.user.id, parse(deleteTicketSchema, body).version, address(req));
  }
}
