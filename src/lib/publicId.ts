import 'server-only';
// Boards and the VP board identify people by an opaque id instead of their email, so no player ever receives
// someone else's email. HMAC (not a bare hash) so ids can't be reversed by hashing a staff list.
import { createHmac } from 'node:crypto';

const key = () => process.env.PUBLIC_ID_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'mock';

/** Emails become a 16-char id; anything else (team ids, mock person ids) passes through. */
export const publicId = (value: string): string => (value.includes('@') ? createHmac('sha256', key()).update(value).digest('base64url').slice(0, 16) : value);
