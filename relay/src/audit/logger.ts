import { PrismaClient } from '@prisma/client';
import pino from 'pino';

const logger = pino({ name: 'audit-logger' });

let prisma: PrismaClient | null = null;

function getPrisma(): PrismaClient {
  if (prisma) return prisma;
  prisma = new PrismaClient();
  return prisma;
}

interface AuditEntry {
  userId: string;
  action: string;
  planId: string | null;
  details?: Record<string, unknown>;
}

/**
 * Append-only audit logger writing to PostgreSQL via Prisma.
 * Every action plan, HITL decision, and payment event is recorded.
 */
export async function appendAuditLog(entry: AuditEntry): Promise<string> {
  const db = getPrisma();

  try {
    const record = await db.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        planId: entry.planId,
        details: (entry.details ?? {}) as any,
      },
    });

    logger.info(
      {
        audit_id: record.id,
        user_id: entry.userId,
        action: entry.action,
        plan_id: entry.planId,
      },
      'Audit log entry created'
    );

    return record.id;
  } catch (err) {
    // Audit logging must never crash the application.
    // Log the error and continue.
    logger.error(
      {
        err,
        userId: entry.userId,
        action: entry.action,
      },
      'Failed to write audit log'
    );
    return '';
  }
}

/**
 * Query audit logs for a specific user (paginated).
 */
export async function getAuditLogs(
  userId: string,
  cursor?: string,
  limit: number = 50
): Promise<{
  data: Array<{
    id: string;
    action: string;
    planId: string | null;
    details: unknown;
    createdAt: Date;
  }>;
  cursor: string | undefined;
  has_more: boolean;
}> {
  const db = getPrisma();

  const logs = await db.auditLog.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
    select: {
      id: true,
      action: true,
      planId: true,
      details: true,
      createdAt: true,
    },
  });

  const hasMore = logs.length > limit;
  const data = hasMore ? logs.slice(0, limit) : logs;
  const nextCursor = hasMore ? data[data.length - 1]?.id : undefined;

  return {
    data,
    cursor: nextCursor,
    has_more: hasMore,
  };
}

/**
 * Delete all audit logs for a user (GDPR data deletion).
 */
export async function deleteUserAuditLogs(userId: string): Promise<number> {
  const db = getPrisma();

  const result = await db.auditLog.deleteMany({
    where: { userId },
  });

  logger.info(
    { userId, deletedCount: result.count },
    'User audit logs deleted (GDPR)'
  );

  return result.count;
}
