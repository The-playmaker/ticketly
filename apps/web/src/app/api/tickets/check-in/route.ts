import { NextResponse } from "next/server";
import { checkInSchema, manualCheckInSchema } from "@/lib/validators";
import { CheckInService } from "@/services/check-in-service";
import { getOptionalSession } from "@/lib/auth/session";
import {
  canForceCheckInOverride,
  canScanTickets,
  AuthorizationError,
  type AuthUser,
} from "@/lib/auth/rbac";
import { canAccessAssignedEvent } from "@/lib/auth/event-access";
import { prisma } from "@/lib/db";
import { clientIp, rateLimit } from "@/lib/security/rate-limit";
import { verifyMobileSession } from "@/app/api/mobile/auth/login/route";
import { AppError, jsonError } from "@/lib/api-error";
import { looksLikeDynamicQrCredential } from "@/lib/tickets/dynamic-qr";
import type { CheckInEventAccess } from "@/services/check-in-service";
import {
  SCANNER_EVENT_TTL_MS,
  SCANNER_USER_TTL_MS,
  createTtlCache,
} from "@/lib/auth/scanner-cache";

type ScannerUser = AuthUser & { eventAssignments?: { eventId: string }[] };

const userCache = createTtlCache<ScannerUser | null>(SCANNER_USER_TTL_MS);
const eventCache = createTtlCache<{ id: string; organizationId: string } | null>(
  SCANNER_EVENT_TTL_MS
);

/** Staff + active memberships + event assignments, cached briefly per instance. */
function loadScannerUser(userId: string): Promise<ScannerUser | null> {
  return userCache.get(userId, async () => {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: { where: { isActive: true } },
        eventAssignments: { select: { eventId: true } },
      },
    });
    if (!user?.isActive) return null;
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      globalRole: user.globalRole,
      isActive: user.isActive,
      memberships: user.memberships,
      eventAssignments: user.eventAssignments,
    };
  });
}

async function loadEventOrg(eventId: string) {
  const event = await eventCache.get(eventId, () =>
    prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, organizationId: true },
    })
  );
  if (!event) throw new AppError("NOT_FOUND", "Arrangement ikke funnet", 404);
  return event;
}

function eventAccessFor(user: ScannerUser): CheckInEventAccess {
  return {
    canAccessEvent: (event) =>
      canScanTickets(user, event.organizationId) &&
      canAccessAssignedEvent(user, event),
  };
}

async function resolveUser(req: Request): Promise<ScannerUser> {
  const mobileId = await verifyMobileSession(req.headers.get("authorization"));
  const userId = mobileId ?? (await getOptionalSession())?.id;
  if (!userId) throw new AuthorizationError("Unauthorized");
  // Memberships + assignments come from the DB (not a possibly stale JWT),
  // cached for SCANNER_USER_TTL_MS so a busy door does not re-read them per scan.
  const user = await loadScannerUser(userId);
  if (!user) throw new AuthorizationError("Unauthorized");
  return user;
}

/**
 * Keep-warm ping used by the web scanner while it is open: wakes this exact
 * serverless function and its DB connection so the next real scan is fast.
 * Returns no data.
 */
export async function GET(req: Request) {
  const rl = rateLimit(`qr-warm:${clientIp(req)}`, 30);
  if (rl.success) {
    await prisma.$queryRaw`SELECT 1`.catch(() => undefined);
  }
  return new NextResponse(null, { status: 204 });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`qr-validate:${ip}`, 120);
  if (!rl.success) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  try {
    const user = await resolveUser(req);
    const body = await req.json();

    if (body.ticketId) {
      const parsed = manualCheckInSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: "Ugyldig data" }, { status: 400 });
      }
      const event = await loadEventOrg(parsed.data.eventId);
      if (
        !canScanTickets(user, event.organizationId) ||
        !canAccessAssignedEvent(user, event)
      ) {
        throw new AuthorizationError();
      }

      if (parsed.data.forceOverride) {
        if (!canForceCheckInOverride(user, event.organizationId)) {
          throw new AuthorizationError("Override krever høyere tilgang");
        }
        if (!parsed.data.note?.trim()) {
          return NextResponse.json(
            { error: { code: "REASON_REQUIRED", message: "Begrunnelse kreves for override" } },
            { status: 400 }
          );
        }
      }

      const result = await CheckInService.checkInByTicketId({
        ...parsed.data,
        checkedInBy: user.id,
        eventAccess: eventAccessFor(user),
      });
      return NextResponse.json(result);
    }

    const parsed = checkInSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Ugyldig data" }, { status: 400 });
    }

    const event = await loadEventOrg(parsed.data.eventId);
    if (
      !canScanTickets(user, event.organizationId) ||
      !canAccessAssignedEvent(user, event)
    ) {
      throw new AuthorizationError();
    }

    // Accept full URL or raw token from QR — never log the raw credential
    const raw = parsed.data.token;
    let token = raw;
    if (looksLikeDynamicQrCredential(raw)) {
      token = raw;
    } else {
      const match = raw.match(/\/t\/verify\/([^/?#]+)/);
      token = match?.[1] ?? raw;
    }

    const result = await CheckInService.checkInByToken({
      token,
      eventId: parsed.data.eventId,
      deviceId: parsed.data.deviceId,
      checkedInBy: user.id,
      eventAccess: eventAccessFor(user),
    });

    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof AuthorizationError) {
      const status = e.message === "Unauthorized" ? 401 : 403;
      return NextResponse.json(
        { error: { code: status === 401 ? "UNAUTHORIZED" : "FORBIDDEN", message: e.message } },
        { status }
      );
    }
    return jsonError(e);
  }
}
