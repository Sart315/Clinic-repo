import { NextRequest, NextResponse } from 'next/server';
import {
  checkPinRateLimit,
  clearPinAttempts,
  issueSecretaryToken,
  recordFailedPinAttempt,
  verifySecretaryPin,
} from '@/src/lib/secretaryAuth';

function getClientKey(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return req.headers.get('x-real-ip') || 'local-session';
}

export async function POST(req: NextRequest) {
  const clientKey = getClientKey(req);
  const limit = checkPinRateLimit(clientKey);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        error: `Too many failed attempts. Please wait ${limit.retryAfterSec}s before trying again.`,
        retryAfterSec: limit.retryAfterSec,
      },
      { status: 429 }
    );
  }

  let body: { pin?: unknown };
  try {
    body = (await req.json()) as { pin?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
  }

  const pin = typeof body.pin === 'string' ? body.pin : '';
  if (!/^\d{4,8}$/.test(pin.trim())) {
    const attempt = recordFailedPinAttempt(clientKey);
    return NextResponse.json(
      {
        error: attempt.locked
          ? `Too many failed attempts. Please wait ${attempt.retryAfterSec}s.`
          : 'Invalid credentials.',
        retryAfterSec: attempt.retryAfterSec,
      },
      { status: 401 }
    );
  }

  if (!verifySecretaryPin(pin)) {
    const attempt = recordFailedPinAttempt(clientKey);
    return NextResponse.json(
      {
        error: attempt.locked
          ? `Too many failed attempts. Please wait ${attempt.retryAfterSec}s.`
          : 'Invalid credentials.',
        retryAfterSec: attempt.retryAfterSec,
      },
      { status: 401 }
    );
  }

  clearPinAttempts(clientKey);
  const session = issueSecretaryToken();
  return NextResponse.json({
    authenticated: true,
    token: session.token,
    expiresAt: session.expiresAt,
  });
}
