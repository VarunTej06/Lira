import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseUUIDPipe, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { ZodType } from 'zod';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { EntryChangesService } from './entry-changes.service';
import { deleteEntrySchema, historyQuery, listEntriesQuery, saveEntrySchema } from './entry-schemas';
import { StandupEntriesService, type Actor } from './standup-entries.service';

function parse<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(result.error) });
  return result.data;
}

const actor = (req: AuthedRequest): Actor => ({ me: req.me, ip: req.ip ?? 'unknown' });

/** Written stand-up notes (ADR-0013). The writer is always the signed-in person: no route names another. */
@Controller('orgs/:orgId/standup-entries')
@UseGuards(ClientGuard, SessionGuard)
export class StandupEntriesController {
  private readonly entries: StandupEntriesService;
  private readonly changes: EntryChangesService;

  constructor(@Inject(StandupEntriesService) entries: StandupEntriesService, @Inject(EntryChangesService) changes: EntryChangesService) {
    this.entries = entries;
    this.changes = changes;
  }

  @Get()
  list(@Param('orgId') orgId: string, @Query() query: unknown, @Req() req: AuthedRequest) {
    return this.entries.list(req.me, orgId, parse(listEntriesQuery, query));
  }

  @Get('history')
  history(@Param('orgId') orgId: string, @Query() query: unknown, @Req() req: AuthedRequest) {
    return this.entries.history(req.me, orgId, parse(historyQuery, query));
  }

  @Get('changes')
  changesSince(@Param('orgId') orgId: string, @Query() query: unknown, @Req() req: AuthedRequest) {
    return this.changes.changes(req.me, orgId, parse(listEntriesQuery, query));
  }

  @Put('mine')
  save(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.entries.save(actor(req), orgId, parse(saveEntrySchema, body));
  }

  @Delete('mine')
  @HttpCode(204)
  async removeMine(@Param('orgId') orgId: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    await this.entries.removeMine(actor(req), orgId, parse(deleteEntrySchema, body));
  }

  /** Owner and Admin only: delete, never edit. */
  @Delete(':id')
  @HttpCode(204)
  async moderate(@Param('orgId') orgId: string, @Param('id', ParseUUIDPipe) id: string, @Req() req: AuthedRequest) {
    await this.entries.moderate(actor(req), orgId, id);
  }
}
