import { NextRequest, NextResponse } from 'next/server';
import { handleApiRequest } from '@/netlify/functions/api.mjs';

async function delegateToNetlifyFunction(req: NextRequest) {
  const method = req.method || 'GET';
  const bodyText = method === 'GET' || method === 'HEAD' ? '' : await req.text();
  const headers: Record<string, string> = {};
  req.headers.forEach((value, key) => {
    headers[key] = value;
  });

  const result = await handleApiRequest({
    method,
    url: req.url,
    headers,
    bodyText,
  });

  return NextResponse.json(result.json, {
    status: result.status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}

export async function GET(req: NextRequest) {
  return delegateToNetlifyFunction(req);
}

export async function POST(req: NextRequest) {
  return delegateToNetlifyFunction(req);
}
