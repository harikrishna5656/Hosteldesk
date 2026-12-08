import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: Error & { status?: number; code?: string }, _req: Request, res: Response, _next: NextFunction): void {
  const status = err.status || 500;
  console.error(`[Error] ${err.message}`);
  res.status(status).json({
    error: status >= 500 ? 'Internal server error' : err.message,
    code: err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'),
    message: process.env.NODE_ENV === 'development' ? err.message : undefined,
  });
}
