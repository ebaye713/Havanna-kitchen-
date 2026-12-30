import { useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { signInWithGoogle, apiFetch, logOutFirebase } from '../lib/firebase';

export type AppRole = 'customer' | 'staff' | 'driver' | 'admin';

export interface SessionUser {
  id: number;
  email: string;
  fullName: string;
  phone?: string | null;
  role: AppRole;
}

interface StaffLoginViewProps {
  onSuccess: (user: SessionUser, staffToken: string | null) => void;
  onBackHome: () => void;
}

export function StaffLoginView({ onSuccess, onBackHome }: StaffLoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/staff/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to sign in.');
        return;
      }
      onSuccess(data.user as SessionUser, data.token as string);
    } catch {
      setError('Unable to reach the sign-in server. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      const res = await apiFetch('/api/auth/me');
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to verify your Google account.');
        await logOutFirebase();
        return;
      }
      const user = data.user as SessionUser;
      if (!['admin', 'staff', 'driver'].includes(user.role)) {
        setError(
          'This Google account does not have staff, driver, or admin access.'
        );
        await logOutFirebase();
        return;
      }
      onSuccess(user, null);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/unauthorized-domain') {
        setError(
          `Add "${window.location.hostname}" to Firebase Authentication Authorized domains to enable Google sign-in here.`
        );
      } else if (code === 'auth/popup-blocked') {
        setError('Sign-in popup was blocked by your browser. Allow popups for this site and try again.');
      } else if (code === 'auth/popup-closed-by-user') {
        setError('Google sign-in popup was closed before finishing.');
      } else {
        setError('Google sign-in was cancelled or failed.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#171412] px-4 py-12 text-[#F8F3EC]">
      <div className="w-full max-w-md">
        <button
          type="button"
          onClick={onBackHome}
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm text-[#D6C9B8] transition-colors hover:text-[#D9B86C]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Havanna&apos;s KITCHEN
        </button>

        <div className="rounded-lg border border-[#362F29] bg-[#211D1A] p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-2.5 text-[#D9B86C]">
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-medium tracking-wider">
              Team Access
            </span>
          </div>
          <h1 className="mt-2 font-display text-3xl font-semibold text-[#F8F3EC]">
            Staff &amp; Driver Login
          </h1>
          <p className="mt-1.5 text-sm text-[#D6C9B8]/80">
            Accounts are created exclusively by the administrator. Sign in to reach your assigned portal.
          </p>

          <form onSubmit={handlePasswordSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="staff-email"
                className="block text-sm font-medium text-[#F8F3EC]"
              >
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@havannaskitchen.example"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#362F29] bg-[#171412] px-3.5 text-sm text-[#F8F3EC] placeholder:text-[#D6C9B8]/40"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="block text-sm font-medium text-[#F8F3EC]"
              >
                Password
              </label>
              <input
                id="staff-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#362F29] bg-[#171412] px-3.5 text-sm text-[#F8F3EC] placeholder:text-[#D6C9B8]/40"
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-md border border-[#C2521F]/60 bg-[#C2521F]/15 px-3 py-2 text-xs font-medium text-[#F8F3EC]"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[46px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317] disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-[#D6C9B8]/55">
            <div className="h-px flex-1 bg-[#362F29]" />
            <span>or administrator Google sign-in</span>
            <div className="h-px flex-1 bg-[#362F29]" />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="flex min-h-[44px] w-full items-center justify-center rounded-md border border-[#C49A45]/60 bg-[#171412] text-sm font-medium text-[#D9B86C] transition-colors hover:bg-[#2A2521] disabled:opacity-50"
          >
            Continue with Google
          </button>
        </div>
      </div>
    </div>
  );
}
