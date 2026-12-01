import { timingSafeEqual } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { can, type Capability } from '@/lib/auth/roles';
import { getServerSession, type AppUserSession } from '@/lib/auth/server-session';

/**
 * The route handler module: every API route goes through here.
 *
 *   export const GET  = route('read', handler);           // signed-in user with capability
 *   export const POST = route.public(handler);            // anyone (tracking, form submit, …)
 *   export const POST = route.machine(handler);           // CRON_SECRET bearer only
 *   export const POST = route('content:write', handler, { orMachine: true });
 *
 * It owns authentication, the capability check, and error mapping. Handlers
 * throw `HttpError` for messages the client should see; anything else is
 * logged and returned as a generic 500, so raw DB errors never leak.
 */

export type RouteUser = AppUserSession['user'];
type RouteContext = { params: Promise<any> };
type Handler<U> = (req: NextRequest, ctx: RouteContext, user: U) => Response | Promise<Response>;
type RouteFn = (req: NextRequest, ctx: RouteContext) => Promise<Response>;

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export interface RouteDeps {
  getUser(): Promise<RouteUser | null>;
  machineSecret(): string | undefined;
}

export function createRoute(deps: RouteDeps) {
  function isMachine(req: NextRequest): boolean {
    const secret = deps.machineSecret();
    if (!secret) return false;
    const provided = Buffer.from(req.headers.get('authorization') || '');
    const expected = Buffer.from(`Bearer ${secret}`);
    return provided.length === expected.length && timingSafeEqual(provided, expected);
  }

  async function run(fn: () => Response | Promise<Response>): Promise<Response> {
    try {
      return await fn();
    } catch (error) {
      return errorResponse(error);
    }
  }

  function route(capability: Capability, handler: Handler<RouteUser>): RouteFn;
  function route(
    capability: Capability,
    handler: Handler<RouteUser | null>,
    options: { orMachine: true }
  ): RouteFn;
  function route(
    capability: Capability,
    handler: Handler<any>,
    options?: { orMachine?: boolean }
  ): RouteFn {
    return (req, ctx) =>
      run(async () => {
        if (options?.orMachine && isMachine(req)) return handler(req, ctx, null);
        const user = await deps.getUser();
        if (!user) throw new HttpError(401, 'Unauthorized');
        if (!can(user.role, capability)) throw new HttpError(403, 'Forbidden: insufficient privileges');
        return handler(req, ctx, user);
      });
  }

  route.public = (handler: Handler<null>): RouteFn => (req, ctx) => run(() => handler(req, ctx, null));

  route.machine = (handler: Handler<null>): RouteFn => (req, ctx) =>
    run(() => {
      if (!deps.machineSecret()) throw new HttpError(503, 'Machine endpoint is not configured');
      if (!isMachine(req)) throw new HttpError(401, 'Unauthorized');
      return handler(req, ctx, null);
    });

  return route;
}

function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.status });
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }
  console.error('Unhandled API error:', error);
  return NextResponse.json({ success: false, error: 'Something went wrong' }, { status: 500 });
}

export const route = createRoute({
  getUser: async () => (await getServerSession())?.user ?? null,
  machineSecret: () => process.env.CRON_SECRET,
});
