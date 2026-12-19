interface Env {
  SSO_API_URL?: string;
}

interface PagesContext<TEnv> {
  request: Request;
  env: TEnv;
}

const GENERIC_ERROR_MESSAGE =
  'Đã có lỗi xảy ra trong quá trình xử lý, vui lòng thử lại sau hoặc liên hệ hỗ trợ.';

function jsonError(status: number, code: string): Response {
  return new Response(
    JSON.stringify({
      success: false,
      error: {
        code,
        message: GENERIC_ERROR_MESSAGE,
      },
    }),
    {
      status,
      headers: {
        'Content-Type': 'application/json',
      },
    }
  );
}

export async function onRequest(context: PagesContext<Env>): Promise<Response> {
  const rawApiUrl = context.env.SSO_API_URL?.trim();
  if (!rawApiUrl) {
    console.error('[SSO_API_PROXY_ERROR] Missing required env: SSO_API_URL');
    return jsonError(500, 'SERVICE_UNAVAILABLE');
  }

  const incomingUrl = new URL(context.request.url);
  const targetBase = rawApiUrl.replace(/\/+$/, '');
  const targetUrl = `${targetBase}${incomingUrl.pathname}${incomingUrl.search}`;

  const headers = new Headers(context.request.headers);
  headers.delete('host');

  const cfIp = context.request.headers.get('cf-connecting-ip');
  if (cfIp) {
    const existingXff = headers.get('x-forwarded-for');
    headers.set('x-forwarded-for', existingXff ? `${cfIp}, ${existingXff}` : cfIp);
  }

  const method = context.request.method;
  const hasBody = method !== 'GET' && method !== 'HEAD' && Boolean(context.request.body);

  try {
    const upstreamRes = await fetch(targetUrl, {
      method,
      headers,
      body: hasBody ? context.request.body : undefined,
      redirect: 'manual',
    });

    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: new Headers(upstreamRes.headers),
    });
  } catch (err) {
    console.error('[SSO_API_PROXY_ERROR]', err);
    return jsonError(502, 'UPSTREAM_ERROR');
  }
}
