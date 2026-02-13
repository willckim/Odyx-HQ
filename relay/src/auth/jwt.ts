import jwt from 'jsonwebtoken';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { v7 as uuidv7 } from 'uuid';
import type { JWTPayload, Tier } from '../types/index.js';

let privateKey: string | null = null;
let publicKey: string | null = null;

function getPrivateKey(): string {
  if (privateKey) return privateKey;
  const keyPath = process.env.JWT_PRIVATE_KEY_PATH;
  if (!keyPath) throw new Error('JWT_PRIVATE_KEY_PATH is not set');
  privateKey = fs.readFileSync(keyPath, 'utf-8');
  return privateKey;
}

function getPublicKey(): string {
  if (publicKey) return publicKey;
  const keyPath = process.env.JWT_PUBLIC_KEY_PATH;
  if (!keyPath) throw new Error('JWT_PUBLIC_KEY_PATH is not set');
  publicKey = fs.readFileSync(keyPath, 'utf-8');
  return publicKey;
}

const ALGORITHM = 'RS256' as const;
const ISSUER = 'odyx-relay';
const AUDIENCE = 'odyx-extension';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
  refreshTokenHash: string;
  expiresAt: Date;
  jti: string;
}

export function issueTokenPair(
  userId: string,
  tier: Tier,
  stripeCustomerId: string | null
): TokenPair {
  const jti = uuidv7();
  const accessTTL = parseInt(process.env.JWT_ACCESS_TTL ?? '3600', 10);
  const refreshTTL = parseInt(process.env.JWT_REFRESH_TTL ?? '2592000', 10);

  const accessToken = jwt.sign(
    {
      sub: userId,
      tier,
      stripe_customer_id: stripeCustomerId,
      jti,
    },
    getPrivateKey(),
    {
      algorithm: ALGORITHM,
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: accessTTL,
    }
  );

  const refreshToken = crypto.randomBytes(64).toString('base64url');
  const refreshTokenHash = crypto
    .createHash('sha256')
    .update(refreshToken)
    .digest('hex');

  const expiresAt = new Date(Date.now() + refreshTTL * 1000);

  return {
    accessToken,
    refreshToken,
    refreshTokenHash,
    expiresAt,
    jti,
  };
}

export function verifyAccessToken(token: string): JWTPayload {
  const decoded = jwt.verify(token, getPublicKey(), {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  return decoded as JWTPayload;
}

export function hashRefreshToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
