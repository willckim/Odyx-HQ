import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import pinoHttp from 'pino-http';
import pino from 'pino';
import { requestIdMiddleware } from './middleware/request-id.js';
import { globalErrorHandler } from './middleware/error-handler.js';
import authRoutes from './routes/auth.js';
import intentRoutes from './routes/intent.js';
import paymentRoutes from './routes/payment.js';
import userRoutes from './routes/user.js';
import healthRoutes from './routes/health.js';

const logger = pino({ name: 'odyx-relay' });

const app = express();
const PORT = parseInt(process.env.PORT ?? '8080', 10);

// ---------------------------------------------------------------------------
// Security Middleware
// ---------------------------------------------------------------------------
app.use(helmet());

const corsOrigins = process.env.CORS_ORIGINS
  ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
  : [];

app.use(
  cors({
    origin: corsOrigins,
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Odyx-Client-Version',
      'X-Odyx-Request-ID',
    ],
    credentials: true,
    maxAge: 86400,
  })
);

// ---------------------------------------------------------------------------
// Logging
// ---------------------------------------------------------------------------
app.use(
  pinoHttp({
    logger,
    customProps: (req) => ({
      requestId: (req as express.Request & { requestId?: string }).requestId,
    }),
    redact: ['req.headers.authorization'],
  })
);

// ---------------------------------------------------------------------------
// Request ID
// ---------------------------------------------------------------------------
app.use(requestIdMiddleware);

// ---------------------------------------------------------------------------
// Body Parsing
// Note: The /api/v1/payment/webhook route uses raw body parsing,
// which is handled in the payment router before this middleware applies.
// ---------------------------------------------------------------------------
app.use(express.json({ limit: '100kb' }));

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/intent', intentRoutes);
app.use('/api/v1/payment', paymentRoutes);
app.use('/api/v1/user', userRoutes);
app.use('/api/v1/health', healthRoutes);

// ---------------------------------------------------------------------------
// Global Error Handler
// ---------------------------------------------------------------------------
app.use(globalErrorHandler);

// ---------------------------------------------------------------------------
// Server Start
// ---------------------------------------------------------------------------
const server = app.listen(PORT, () => {
  logger.info(
    {
      port: PORT,
      env: process.env.NODE_ENV ?? 'development',
    },
    'Odyx Relay server started'
  );
});

// Graceful shutdown
function gracefulShutdown(signal: string): void {
  logger.info({ signal }, 'Shutdown signal received');
  server.close(() => {
    logger.info('HTTP server closed');
    process.exit(0);
  });

  // Force exit after 10 seconds
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10_000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;
