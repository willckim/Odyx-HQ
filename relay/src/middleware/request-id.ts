import type { Response, NextFunction } from 'express';
import { v7 as uuidv7 } from 'uuid';
import type { AuthenticatedRequest } from '../types/index.js';

/**
 * Generates a UUID v7 request ID and sets it as the X-Odyx-Request-ID header.
 * If the client sends a request ID, it is preserved.
 */
export function requestIdMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const existingId = req.headers['x-odyx-request-id'] as string | undefined;
  const requestId = existingId ?? uuidv7();

  req.requestId = requestId;
  res.setHeader('X-Odyx-Request-ID', requestId);

  next();
}
