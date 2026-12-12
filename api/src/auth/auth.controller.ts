import { BadRequestException, Body, Controller, Get, HttpCode, Inject, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ZodType } from 'zod';
import { CONFIG, type Config } from '../config';
import { AuthService, type SignedIn } from './auth.service';
import { RecoveryService } from './recovery.service';
import { TwoStepService } from './two-step.service';
import { ClientGuard } from './client.guard';
import { RateLimitGuard } from './rate-limit.guard';
import { GoogleLoginService, LOGIN_COOKIE } from './google-login.service';
import { fieldErrors, forgotPasswordSchema, loginSchema, resetPasswordSchema, signupSchema, twoStepCodeSchema, twoStepLoginSchema, verifyEmailSchema } from './schemas';
import { must } from '../common/must';
import { clearedCookie, cookieHeader, cookieName, hashToken, sessionCookie, tokenFromCookieHeader } from './session';

/** The body as the schema allows it, or a 400 that names each field that is wrong. */
function parse<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (!result.success) throw new BadRequestException({ code: 'invalid_input', message: 'Some fields need attention.', fields: fieldErrors(result.error) });
  return result.data;
}

const address = (req: Request): string => req.ip ?? 'unknown';
const agentOf = (req: Request): string | undefined => req.headers['user-agent'];

@Controller()
/** ClientGuard is the CSRF check; RateLimitGuard slows guessing on sign-up, log-in, reset and the Google routes (see rate-limit.guard.ts for the table). */
@UseGuards(ClientGuard, RateLimitGuard)
export class AuthController {
  private readonly auth: AuthService;
  private readonly config: Config;
  private readonly googleLogin: GoogleLoginService;
  private readonly recovery: RecoveryService;
  private readonly twoStep: TwoStepService;

  constructor(@Inject(AuthService) auth: AuthService, @Inject(CONFIG) config: Config, @Inject(GoogleLoginService) googleLogin: GoogleLoginService, @Inject(RecoveryService) recovery: RecoveryService, @Inject(TwoStepService) twoStep: TwoStepService) {
    this.auth = auth;
    this.config = config;
    this.googleLogin = googleLogin;
    this.recovery = recovery;
    this.twoStep = twoStep;
  }

  private tokenOf(req: Request): string | undefined { return tokenFromCookieHeader(req.headers.cookie, cookieName(this.config.cookieSecure)); }
  private get origin(): string { return this.config.allowedOrigins[0] ?? ''; }
  private loginCookie(value: string, maxAge: number): string { return cookieHeader(LOGIN_COOKIE, value, maxAge, { httpOnly: true, secure: this.config.cookieSecure, sameSite: 'Lax', path: '/api/auth/google' }); }

  /** Which ways of signing in this server offers, so the page shows only buttons that work. */
  @Get('auth/providers')
  providers() { return { google: this.googleLogin.enabled, email: this.recovery.enabled }; }

  /** Sends the browser to Google to sign in or sign up. */
  @Get('auth/google/start')
  googleStart(@Query('intent') intent: string | undefined, @Res() res: Response) {
    if (!this.googleLogin.enabled) return res.redirect(302, `${this.origin}/login?error=google`);
    const started = this.googleLogin.start(intent === 'signup' ? 'signup' : 'login');
    res.setHeader('Set-Cookie', this.loginCookie(started.cookie, started.maxAgeSeconds));
    return res.redirect(302, started.url);
  }

  /** Google sends the browser back here with a code. Every check passes, or the person is sent to the log-in page with a plain message. */
  @Get('auth/google/callback')
  async googleCallback(@Query('code') code: string | undefined, @Query('state') state: string | undefined, @Query('error') error: string | undefined, @Req() req: Request, @Res() res: Response) {
    const cleared = this.loginCookie('', 0);
    const failed = () => { res.setHeader('Set-Cookie', cleared); return res.redirect(302, `${this.origin}/login?error=google`); };
    if (!this.googleLogin.enabled || error || !code || !state) return failed();
    // Any failure (the database, an unexpected answer) ends on the log-in page with the sign-in cookie cleared, never on a bare error page.
    const signedIn = await this.googleLogin.finish(code, state, new RegExp(`(?:^|; )${LOGIN_COOKIE}=([^;]*)`).exec(req.headers.cookie ?? '')?.[1], { ip: address(req), userAgent: agentOf(req) }).catch(() => null);
    if (!signedIn) return failed();
    res.setHeader('Set-Cookie', [sessionCookie(signedIn.token, signedIn.maxAgeSeconds, this.config.cookieSecure), cleared]);
    return res.redirect(302, `${this.origin}/app`);
  }

  @Post('auth/signup')
  async signup(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.reply(res, await this.auth.signup(parse(signupSchema, body), address(req), agentOf(req)), 201);
  }

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(parse(loginSchema, body), address(req), agentOf(req));
    if ('challenge' in result) { res.setHeader('Cache-Control', 'no-store'); return { twoStep: true, challenge: result.challenge }; }
    return this.reply(res, result, 200);
  }

  /** The second step of a log-in with two-step sign-in on. */
  @Post('auth/login/two-step')
  @HttpCode(200)
  async loginTwoStep(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const input = parse(twoStepLoginSchema, body);
    return this.reply(res, await this.auth.loginTwoStep(input.challenge, input.code, address(req), agentOf(req)), 200);
  }

  @Get('me/two-step')
  async twoStepStatus(@Req() req: Request) {
    return this.twoStep.overview(await this.userId(req));
  }

  @Post('me/two-step/begin')
  @HttpCode(200)
  async twoStepBegin(@Req() req: Request) {
    const me = await this.auth.me(this.tokenOf(req));
    if (!me) throw new UnauthorizedException('You are not signed in.');
    return this.twoStep.begin(me.user.id, me.user.email);
  }

  @Post('me/two-step/confirm')
  @HttpCode(200)
  async twoStepConfirm(@Body() body: unknown, @Req() req: Request) {
    return { recoveryCodes: await this.twoStep.confirm(await this.userId(req), parse(twoStepCodeSchema, body).code, address(req), this.currentHash(req)) };
  }

  @Post('me/two-step/disable')
  @HttpCode(204)
  async twoStepDisable(@Body() body: unknown, @Req() req: Request) {
    await this.twoStep.disable(await this.userId(req), parse(twoStepCodeSchema, body).code, address(req), this.currentHash(req));
  }

  @Post('auth/logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.tokenOf(req), address(req));
    res.setHeader('Set-Cookie', clearedCookie(this.config.cookieSecure));
  }

  /** Confirms the address the link was sent to. */
  @Post('auth/verify-email')
  @HttpCode(204)
  async verifyEmail(@Body() body: unknown, @Req() req: Request) {
    await this.recovery.verify(parse(verifyEmailSchema, body).token, address(req));
  }

  /** The signed-in person asks for a new confirmation link. */
  @Post('auth/resend-verification')
  @HttpCode(204)
  async resendVerification(@Req() req: Request) {
    const me = await this.auth.me(this.tokenOf(req));
    if (!me) throw new UnauthorizedException('You are not signed in.');
    await this.recovery.resendVerification(me.user);
  }

  /** Same answer whether or not the address has an account. */
  @Post('auth/forgot-password')
  @HttpCode(204)
  async forgotPassword(@Body() body: unknown, @Req() req: Request) {
    await this.recovery.forgot(parse(forgotPasswordSchema, body).email, address(req));
  }

  @Post('auth/reset-password')
  @HttpCode(204)
  async resetPassword(@Body() body: unknown, @Req() req: Request) {
    const input = parse(resetPasswordSchema, body);
    await this.recovery.reset(input.token, input.password, address(req));
  }

  @Get('me')
  async me(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const found = await this.auth.authenticate(this.tokenOf(req));
    res.setHeader('Cache-Control', 'no-store');
    if (!found) throw new UnauthorizedException('You are not signed in.');
    // The page asks who is signed in on every load, so this is where a token that is due for replacing gets its new cookie.
    if (found.rotated) res.setHeader('Set-Cookie', sessionCookie(found.rotated.token, found.rotated.maxAgeSeconds, this.config.cookieSecure));
    return found.me;
  }

  /** The hash of the cookie's token, for the routes that keep this session while they end the others. Call it after `userId`, which has refused a missing cookie. */
  private currentHash(req: Request): string { return hashToken(must(this.tokenOf(req))); }

  private async userId(req: Request): Promise<string> {
    const me = await this.auth.me(this.tokenOf(req));
    if (!me) throw new UnauthorizedException('You are not signed in.');
    return me.user.id;
  }

  private reply(res: Response, signedIn: SignedIn, status: number) {
    res.status(status);
    res.setHeader('Set-Cookie', sessionCookie(signedIn.token, signedIn.maxAgeSeconds, this.config.cookieSecure));
    res.setHeader('Cache-Control', 'no-store');
    return { user: signedIn.user, organisations: signedIn.organisations };
  }
}
