import express from 'express';
import cors from 'cors';
import request from 'supertest';
import { describe, it, expect } from 'vitest';
import { isAllowedCorsOrigin } from '../config/cors.js';

describe('CORS Production Origin Guard', () => {
  const testApp = express();
  testApp.use(
    cors({
      origin: (origin, callback) => {
        if (isAllowedCorsOrigin(origin)) return callback(null, true);
        return callback(null, false);
      },
      credentials: true,
    })
  );
  testApp.post('/api/auth/login', (_req, res) => res.json({ ok: true }));

  it('allows hosteldesk.in, www.hosteldesk.in, app.hosteldesk.in, vercel, and localhost', () => {
    expect(isAllowedCorsOrigin('https://hosteldesk.in')).toBe(true);
    expect(isAllowedCorsOrigin('https://www.hosteldesk.in')).toBe(true);
    expect(isAllowedCorsOrigin('https://app.hosteldesk.in')).toBe(true);
    expect(isAllowedCorsOrigin('https://hosteldesk-ten.vercel.app')).toBe(true);
    expect(isAllowedCorsOrigin('http://localhost:5173')).toBe(true);
    expect(isAllowedCorsOrigin('https://evil-example.com')).toBe(false);
  });

  it('handles OPTIONS preflight from https://hosteldesk.in without returning 500', async () => {
    const allowedRes = await request(testApp)
      .options('/api/auth/login')
      .set('Origin', 'https://hosteldesk.in')
      .set('Access-Control-Request-Method', 'POST');

    expect(allowedRes.status).toBe(204);
    expect(allowedRes.headers['access-control-allow-origin']).toBe('https://hosteldesk.in');
    expect(allowedRes.headers['access-control-allow-credentials']).toBe('true');

    const deniedRes = await request(testApp)
      .options('/api/auth/login')
      .set('Origin', 'https://evil-example.com')
      .set('Access-Control-Request-Method', 'POST');

    expect(deniedRes.status).toBeLessThan(500);
    expect(deniedRes.headers['access-control-allow-origin']).toBeUndefined();
  });
});
