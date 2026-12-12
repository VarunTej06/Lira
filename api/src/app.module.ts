import { type DynamicModule, Module } from '@nestjs/common';
import { AccessService } from './access/access.service';
import { AiController } from './ai/ai.controller';
import { AiSettingsController } from './ai/settings.controller';
import { AiSettingsService } from './ai/settings.service';
import { AiService } from './ai/ai.service';
import { AiConfirmService } from './ai/ai-confirm.service';
import { AiMessageService } from './ai/ai-message.service';
import { AiApplyService } from './ai/apply.service';
import { AiPreviewsService } from './ai/previews.service';
import { AiUndoService } from './ai/undo.service';
import { AiSupportService } from './ai/ai-support.service';
import { AI_HTTP, type AiHttp } from './ai/providers';
import { GoogleLoginService } from './auth/google-login.service';
import { GOOGLE_HTTP, GoogleService, type Http } from './google/google.service';
import { GoogleController } from './google/google.controller';
import { AttachmentsController } from './attachments/attachments.controller';
import { AttachmentsService } from './attachments/attachments.service';
import { ScanAuth, SCAN_HTTP, type ScanHttp } from './attachments/scan-auth';
import { ScanResultController } from './attachments/scan-result.controller';
import { ScanService } from './attachments/scan.service';
import { AzureBlobStore, BLOB_STORE, type BlobStore } from './attachments/blob-store';
import { AuditService } from './audit/audit.service';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionsService } from './auth/sessions.service';
import { AccountService } from './auth/account.service';
import { MeSessionsController } from './auth/me-sessions.controller';
import { ReauthGuard } from './auth/reauth.guard';
import { RecoveryService } from './auth/recovery.service';
import { TwoStepService } from './auth/two-step.service';
import { BREACH_HTTP, BreachService, type BreachHttp } from './auth/breach.service';
import { MaintenanceService } from './maintenance/maintenance.service';
import { AcsMailer } from './mail/acs-mailer';
import { ChangesService } from './realtime/changes.service';
import { EventsController } from './realtime/events.controller';
import { RemindersController } from './reminders/reminders.controller';
import { RemindersService } from './reminders/reminders.service';
import { NoSystemMailer, SYSTEM_MAILER, type SystemMailer } from './mail/mailer';
import { ClientGuard } from './auth/client.guard';
import { CONFIG, type Config } from './config';
import { DbService } from './db/db.service';
import { EMAIL_SENDER, NoEmailSender, type EmailSender } from './invitations/email';
import { InvitationsController } from './invitations/invitations.controller';
import { InvitationsService } from './invitations/invitations.service';
import { KvController } from './kv/kv.controller';
import { KvService } from './kv/kv.service';
import { VotesController } from './objects/votes.controller';
import { VotesService } from './objects/votes.service';
import { ObjectsController } from './objects/objects.controller';
import { ObjectsService } from './objects/objects.service';
import { PeopleController } from './people/people.controller';
import { PeopleService } from './people/people.service';
import { SprintsController } from './sprints/sprints.controller';
import { SprintsService } from './sprints/sprints.service';
import { EntryChangesService } from './standups/entry-changes.service';
import { EntryScopeService } from './standups/entry-scope.service';
import { StandupEntriesController } from './standups/standup-entries.controller';
import { StandupEntriesService } from './standups/standup-entries.service';
import { StandupsController } from './standups/standups.controller';
import { StandupsService } from './standups/standups.service';
import { SessionGuard } from './auth/session.guard';
import { HealthController } from './health/health.controller';
import { MetricsGuard } from './health/metrics.guard';
import { MetricsService } from './observability/metrics.service';
import { TicketsController } from './tickets/tickets.controller';
import { TicketsService } from './tickets/tickets.service';
import { SpacesController } from './spaces/spaces.controller';
import { SpacesService } from './spaces/spaces.service';

/** Things a test replaces: file storage, email, and the way Google is reached. The real server uses none of these. */
export interface AppOverrides { blobStore?: BlobStore; emailSender?: EmailSender; systemMailer?: SystemMailer; googleHttp?: Http; breachHttp?: BreachHttp; aiHttp?: AiHttp; scanHttp?: ScanHttp }

@Module({})
export class AppModule {}

/** The whole API wired for these settings. `blobStore` and the others let a test supply fakes; the real server builds them from its settings. */
export function appModule(config: Config, overrides: AppOverrides = {}): DynamicModule {
  const blobStore = overrides.blobStore ?? (config.storage ? new AzureBlobStore(config.storage.account, config.storage.key, config.storage.container) : null);
  return {
    module: AppModule,
    controllers: [AiController, AiSettingsController, VotesController, AuthController, MeSessionsController,RemindersController, EventsController, SpacesController, TicketsController, AttachmentsController, ScanResultController, KvController, PeopleController, ObjectsController, InvitationsController, StandupsController, StandupEntriesController, SprintsController, GoogleController, HealthController],
    providers: [{ provide: CONFIG, useValue: config }, DbService, AuditService, MetricsService, VotesService, AuthService, SessionsService, AccountService, ReauthGuard,RecoveryService, TwoStepService, BreachService, MaintenanceService, RemindersService, ChangesService, ClientGuard, MetricsGuard, SessionGuard, SpacesService, TicketsService, AttachmentsService, ScanService, ScanAuth, KvService, AccessService, PeopleService, ObjectsService, InvitationsService, StandupsService, EntryScopeService, StandupEntriesService, EntryChangesService, SprintsService, AiService, AiMessageService, AiConfirmService, AiApplyService, AiUndoService, AiPreviewsService, AiSupportService, AiSettingsService,
      { provide: SCAN_HTTP, useValue: overrides.scanHttp ?? fetch },
      { provide: AI_HTTP, useValue: overrides.aiHttp ?? fetch },
      { provide: BLOB_STORE, useValue: blobStore }, GoogleService, GoogleLoginService, { provide: GOOGLE_HTTP, useValue: overrides.googleHttp ?? fetch },
      { provide: BREACH_HTTP, useValue: overrides.breachHttp ?? fetch },
      { provide: SYSTEM_MAILER, useValue: overrides.systemMailer ?? (config.mail ? new AcsMailer(config.mail.connectionString, config.mail.from) : new NoSystemMailer()) },
      { provide: EMAIL_SENDER, useFactory: (google: GoogleService) => overrides.emailSender ?? (config.google ? google : new NoEmailSender()), inject: [GoogleService] }],
  };
}
