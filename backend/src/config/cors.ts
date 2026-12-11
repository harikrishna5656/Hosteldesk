export function buildAllowedOrigins(): Set<string> {
  return new Set(
    [
      'http://localhost:8080',
      'http://localhost:8081',
      'http://localhost:3000',
      'http://localhost:5173',
      'http://127.0.0.1:8080',
      'https://hosteldesk-ten.vercel.app',
      'https://hosteldesk.in',
      'https://www.hosteldesk.in',
      'https://app.hosteldesk.in',
      process.env.FRONTEND_URL,
      ...(process.env.CORS_ORIGINS ? process.env.CORS_ORIGINS.split(',') : []),
    ]
      .map((o) => (o || '').trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
}

export function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return true;
  const clean = origin.trim().replace(/\/+$/, '');
  const allowedOrigins = buildAllowedOrigins();

  return (
    allowedOrigins.has(clean) ||
    /^https?:\/\/([a-z0-9-]+\.)?hosteldesk\.in$/i.test(clean) ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(clean) ||
    /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(clean)
  );
}
