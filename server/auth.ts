import { createHmac, timingSafeEqual } from 'node:crypto';

// Токен входа: "<profileId>.<HMAC-подпись>". Секрет задаётся на сервере.
export function signToken(profileId: string, secret: string): string {
  const sig = createHmac('sha256', secret).update(profileId).digest('hex');
  return `${profileId}.${sig}`;
}

export function verifyToken(token: string, secret: string): string | null {
  const dot = token.lastIndexOf('.');
  if (dot <= 0) return null;
  const profileId = token.slice(0, dot);
  const expected = Buffer.from(signToken(profileId, secret));
  const given = Buffer.from(token);
  if (expected.length !== given.length) return null;
  return timingSafeEqual(expected, given) ? profileId : null;
}
