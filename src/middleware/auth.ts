import type { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import { type AppRole, verifyStaffToken } from '../lib/security.ts';

export interface AuthUser {
  id: number;
  uid: string | null;
  email: string;
  fullName: string;
  role: AppRole;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
}

const DEFAULT_ADMIN_EMAIL = (
  process.env['ADMIN_EMAIL'] || 'ebayepatience@gmail.com'
)
  .trim()
  .toLowerCase();

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const token = header.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  try {
    // Path A: HMAC staff/driver email+password session token
    if (token.startsWith('hk_')) {
      const payload = verifyStaffToken(token);
      if (!payload) {
        res.status(401).json({ error: 'Session expired or invalid.' });
        return;
      }
      const [row] = await db
        .select({
          id: users.id,
          uid: users.uid,
          email: users.email,
          fullName: users.fullName,
          role: users.role,
          isActive: users.isActive,
          tokenVersion: users.tokenVersion,
        })
        .from(users)
        .where(eq(users.id, payload.userId))
        .limit(1);

      if (
        !row ||
        !row.isActive ||
        row.tokenVersion !== payload.tv ||
        row.email !== payload.email
      ) {
        res.status(401).json({ error: 'Session revoked or account disabled.' });
        return;
      }

      req.authUser = {
        id: row.id,
        uid: row.uid,
        email: row.email,
        fullName: row.fullName,
        role: row.role as AppRole,
      };
      next();
      return;
    }

    // Path B: Firebase ID token (Google Sign-In for Admin / Customers)
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').trim().toLowerCase();
    if (!email) {
      res.status(401).json({ error: 'Verified email is required.' });
      return;
    }

    const fullName = decoded.name || email.split('@')[0];
    const isInitialAdmin = email === DEFAULT_ADMIN_EMAIL;

    const [existing] = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    let dbUser = existing;
    if (!dbUser) {
      const inserted = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          email,
          fullName,
          role: isInitialAdmin ? 'admin' : 'customer',
          isActive: true,
        })
        .onConflictDoUpdate({
          target: users.email,
          set: { uid: decoded.uid, updatedAt: new Date() },
        })
        .returning();
      dbUser = inserted[0];
    } else if (!dbUser.uid || (isInitialAdmin && dbUser.role !== 'admin')) {
      const updated = await db
        .update(users)
        .set({
          uid: decoded.uid,
          role: isInitialAdmin ? 'admin' : dbUser.role,
          updatedAt: new Date(),
        })
        .where(eq(users.id, dbUser.id))
        .returning();
      dbUser = updated[0];
    }

    if (!dbUser.isActive) {
      res.status(403).json({ error: 'This account has been deactivated.' });
      return;
    }

    req.authUser = {
      id: dbUser.id,
      uid: dbUser.uid,
      email: dbUser.email,
      fullName: dbUser.fullName,
      role: dbUser.role as AppRole,
    };
    next();
  } catch (err) {
    console.error('Auth verification failed:', err);
    res.status(401).json({ error: 'Invalid authentication token.' });
  }
}

export function requireRoles(...allowed: AppRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowed.includes(req.authUser.role)) {
      res.status(403).json({ error: 'You do not have permission for this action.' });
      return;
    }
    next();
  };
}
