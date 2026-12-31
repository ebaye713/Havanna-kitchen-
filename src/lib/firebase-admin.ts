import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function readBundledProjectId(): string | undefined {
  const candidates: Array<string | URL> = [
    new URL('../../firebase-applet-config.json', import.meta.url),
    path.join(process.cwd(), 'firebase-applet-config.json'),
  ];

  // Fallback relative to this file when bundled into api/index
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(dir, '../firebase-applet-config.json'));
  } catch {
    // ignore
  }

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        const parsed = JSON.parse(readFileSync(candidate, 'utf8')) as { projectId?: string };
        if (parsed.projectId?.trim()) return parsed.projectId.trim();
      }
    } catch {
      // try next candidate
    }
  }
  return undefined;
}

function initAdminApp() {
  if (getApps().length) return getApp();

  const projectId = process.env['FIREBASE_PROJECT_ID']?.trim() || readBundledProjectId();
  const serviceAccountJson = process.env['FIREBASE_SERVICE_ACCOUNT_JSON']?.trim();

  if (serviceAccountJson) {
    try {
      const parsed = JSON.parse(serviceAccountJson) as ServiceAccount;
      return initializeApp({
        credential: cert(parsed),
        projectId: parsed.projectId || projectId,
      });
    } catch (err) {
      console.error('Failed parsing FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    }
  }

  const clientEmail = process.env['FIREBASE_CLIENT_EMAIL']?.trim();
  const privateKey = process.env['FIREBASE_PRIVATE_KEY']?.replace(/\\n/g, '\n').trim();
  if (clientEmail && privateKey) {
    return initializeApp({
      credential: cert({ projectId, clientEmail, privateKey }),
      projectId,
    });
  }

  // Fallback: uses Application Default Credentials on GCP/AI Studio,
  // and Google public JWT certificates for verifyIdToken when projectId is set.
  return initializeApp(projectId ? { projectId } : undefined);
}

export const adminAuth = getAuth(initAdminApp());
