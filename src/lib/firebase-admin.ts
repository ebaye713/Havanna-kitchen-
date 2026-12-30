import { cert, getApp, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json';

function initAdminApp() {
  if (getApps().length) return getApp();

  const projectId = process.env['FIREBASE_PROJECT_ID']?.trim() || firebaseConfig.projectId;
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
  return initializeApp({ projectId });
}

export const adminAuth = getAuth(initAdminApp());
