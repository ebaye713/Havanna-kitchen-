import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';

interface DriverInviteViewProps {
  onGoToLogin: () => void;
  onBackHome: () => void;
}

interface InviteDetails {
  fullName: string;
  email: string;
  expiresAt: string;
}

export function DriverInviteView({ onGoToLogin, onBackHome }: DriverInviteViewProps) {
  const [token] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('token') || '').trim();
  });

  const [status, setStatus] = useState<'loading' | 'valid' | 'invalid' | 'done'>('loading');
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setStatus('invalid');
      setError('This invite link is missing its security token.');
      return;
    }
    let cancelled = false;
    fetch(`/api/driver-invite/verify?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setStatus('invalid');
          setError(data.error || 'This invite link has expired or is no longer valid.');
          return;
        }
        setInvite({
          fullName: data.fullName,
          email: data.email,
          expiresAt: data.expiresAt,
        });
        setStatus('valid');
      })
      .catch(() => {
        if (!cancelled) {
          setStatus('invalid');
          setError('Unable to verify invite link right now. Please try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/driver-invite/accept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Unable to save your password.');
        return;
      }
      setStatus('done');
    } catch {
      setError('Network error while activating your account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#171412] px-4 py-12 text-[#F8F3EC]">
      <div className="animate-modal-in w-full max-w-md">
        <button
          type="button"
          onClick={onBackHome}
          className="mb-6 inline-flex min-h-[40px] items-center gap-2 text-sm text-[#D6C9B8] transition-colors hover:text-[#D9B86C]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Havanna&apos;s KITCHEN
        </button>

        <div className="rounded-lg border border-[#362F29] bg-[#211D1A] p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-2 text-[#D9B86C]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span className="text-xs font-medium tracking-wider">Driver Onboarding</span>
          </div>

          {status === 'loading' && (
            <p className="mt-4 text-sm text-[#D6C9B8]">Verifying your secure invite link...</p>
          )}

          {status === 'invalid' && (
            <div className="mt-3 space-y-4">
              <h1 className="font-display text-3xl font-semibold">Invite Unavailable</h1>
              <p className="text-sm text-[#D6C9B8]/85">
                {error || 'This link has expired, been revoked, or already been used.'}
              </p>
              <p className="text-xs text-[#D6C9B8]/65">
                Contact the Havanna&apos;s KITCHEN administrator to request a fresh invite link.
              </p>
              <button
                type="button"
                onClick={onGoToLogin}
                className="min-h-[44px] w-full rounded-md border border-[#C49A45]/60 bg-[#171412] text-sm font-medium text-[#D9B86C] hover:bg-[#2A2521]"
              >
                Go to Staff &amp; Driver Login
              </button>
            </div>
          )}

          {status === 'valid' && invite && (
            <>
              <h1 className="mt-2 font-display text-3xl font-semibold">Set Your Password</h1>
              <p className="mt-1.5 text-sm text-[#D6C9B8]/80">
                Welcome, <strong className="text-[#F8F3EC]">{invite.fullName}</strong>. Choose a password for{' '}
                <span className="text-[#D9B86C]">{invite.email}</span> to access your driver dispatch portal.
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="invite-pw" className="block text-sm font-medium">
                    New password (min 8 characters)
                  </label>
                  <input
                    id="invite-pw"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#362F29] bg-[#171412] px-3.5 text-sm text-[#F8F3EC]"
                  />
                </div>
                <div>
                  <label htmlFor="invite-pw-confirm" className="block text-sm font-medium">
                    Confirm password
                  </label>
                  <input
                    id="invite-pw-confirm"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="mt-1.5 min-h-[44px] w-full rounded-md border border-[#362F29] bg-[#171412] px-3.5 text-sm text-[#F8F3EC]"
                  />
                </div>

                {error && (
                  <p role="alert" className="rounded-md border border-[#C2521F]/60 bg-[#C2521F]/15 px-3 py-2 text-xs font-medium text-[#F8F3EC]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[46px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] transition-colors hover:bg-[#A64317] disabled:opacity-50"
                >
                  {submitting ? 'Activating account...' : 'Activate Driver Account'}
                </button>
              </form>
            </>
          )}

          {status === 'done' && (
            <div className="mt-3 space-y-4">
              <div className="flex items-center gap-2 text-[#D9B86C]">
                <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                <h1 className="font-display text-3xl font-semibold text-[#F8F3EC]">
                  Account Ready
                </h1>
              </div>
              <p className="text-sm text-[#D6C9B8]/85">
                Your driver password has been saved. Sign in at Staff &amp; Driver Login to view your assigned deliveries.
              </p>
              <button
                type="button"
                onClick={onGoToLogin}
                className="flex min-h-[46px] w-full items-center justify-center rounded-md bg-[#C2521F] text-sm font-semibold text-[#F8F3EC] hover:bg-[#A64317]"
              >
                Sign In to Driver Dispatch
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
