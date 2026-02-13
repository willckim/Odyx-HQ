import type { Request, Response, NextFunction } from 'express';
import pino from 'pino';
import { ZodError } from 'zod';

const logger = pino({ name: 'error-handler' });

interface AppError extends Error {
  statusCode?: number;
  isOperational?: boolean;
}

/**
 * Global error handler with Pino logging and sanitized error responses.
 * Never leaks stack traces or internal details in production.
 */
export function globalErrorHandler(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const statusCode = err.statusCode ?? 500;
  const requestId = res.getHeader('X-Odyx-Request-ID') as string | undefined;

  // Log full error details server-side
  logger.error(
    {
      err,
      statusCode,
      method: req.method,
      path: req.path,
      requestId,
    },
    'Request error'
  );

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation Error',
      message: 'Request body validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
      request_id: requestId,
    });
    return;
  }

  // Sanitized response in production
  const isProduction = process.env.NODE_ENV === 'production';

  res.status(statusCode).json({
    error: statusCode >= 500 ? 'Internal Server Error' : err.message,
    message: isProduction && statusCode >= 500
      ? 'An unexpected error occurred'
      : err.message,
    request_id: requestId,
    ...(isProduction ? {} : { stack: err.stack }),
  });
}
