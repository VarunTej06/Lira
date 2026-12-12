import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { ZodType } from 'zod';
import { ClientGuard } from '../auth/client.guard';
import { fieldErrors } from '../auth/schemas';
import { SessionGuard, type AuthedRequest } from '../auth/session.guard';
import { closeSprintSchema, keySchema, patchSprintSchema, scopeSchema } from './schemas';
import { SprintsService, type Writer } from './sprints.service';

function parse<T>(schema: ZodType<T>, value: unknown, field = 'body'): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const fields = field === 'body' ? fieldErrors(result.error) : { [field]: result.error.issues[0]?.message ?? 'Not valid.' };
    throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields });
  }
  return result.data;
}

const writer = (req: AuthedRequest): Writer => ({ me: req.me, ip: req.ip ?? 'unknown' });

/** Sprints (ADR-0015): their goal, capacity, retro, plan and closing are the server's to record. Owner and Admin, or whoever manages every space a sprint covers, change or close it; deleting a sprint is for Owner and Admin. */
@Controller('orgs/:orgId/sprints')
@UseGuards(ClientGuard, SessionGuard)
export class SprintsController {
  private readonly sprints: SprintsService;

  constructor(@Inject(SprintsService) sprints: SprintsService) {
    this.sprints = sprints;
  }

  @Get()
  list(@Param('orgId') orgId: string, @Req() req: AuthedRequest) {
    return this.sprints.list(req.me, orgId);
  }

  @Patch(':scope/:key')
  update(@Param('orgId') orgId: string, @Param('scope') scope: string, @Param('key') key: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.sprints.update(writer(req), orgId, parse(scopeSchema, scope, 'scope'), parse(keySchema, key, 'key'), parse(patchSprintSchema, body));
  }

  @Delete(':key')
  @HttpCode(204)
  async remove(@Param('orgId') orgId: string, @Param('key') key: string, @Req() req: AuthedRequest) {
    await this.sprints.remove(writer(req), orgId, parse(keySchema, key, 'key'));
  }

  @Post(':scope/:key/close')
  close(@Param('orgId') orgId: string, @Param('scope') scope: string, @Param('key') key: string, @Body() body: unknown, @Req() req: AuthedRequest) {
    return this.sprints.close(writer(req), orgId, parse(scopeSchema, scope, 'scope'), parse(keySchema, key, 'key'), parse(closeSprintSchema, body));
  }
}
