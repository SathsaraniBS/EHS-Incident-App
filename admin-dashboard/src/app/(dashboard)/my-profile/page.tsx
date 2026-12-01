'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Check, Circle, Eye, EyeOff, Loader2, Save, UserRound } from 'lucide-react';

/* ---------------------------------------------------------------------------
 * ENDPOINTS used by this page (both are Next.js routes in src/app/api/auth):
 *   GET  /api/auth/me               -> current user (this route already exists)
 *   POST /api/auth/change-password  -> body: { old_password, new_password }
 *                                      (this route has to be added, see the notes)
 * ------------------------------------------------------------------------- */
const ME_URL = '/api/auth/me';
const CHANGE_PASSWORD_URL = '/api/auth/change-password';

type Profile = {
  name: string;
  email: string;
  role: string;
};

type Raw = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');

function toProfile(json: unknown): Profile {
  const root = (json && typeof json === 'object' ? json : {}) as Raw;
  // Accept both { user: {...} } and a flat user object.
  const u = (root.user && typeof root.user === 'object' ? root.user : root) as Raw;
  const email = str(u.email);
  const name = str(u.full_name) || str(u.name) || str(u.username) || email.split('@')[0] || 'User';
  return { name, email, role: str(u.role) };
}

const roleLabel = (role: string) => {
  if (role === 'admin') return 'Administrator';
  if (role === 'client') return 'Client User';
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : 'User';
};

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'U';

/* ---------- password rules ---------- */

const RULES = [
  { id: 'len', label: 'At least 8 characters', test: (p: string) => p.length >= 8 },
  { id: 'upper', label: 'One uppercase letter', test: (p: string) => /[A-Z]/.test(p) },
  { id: 'lower', label: 'One lowercase letter', test: (p: string) => /[a-z]/.test(p) },
  { id: 'num', label: 'One number', test: (p: string) => /\d/.test(p) },
];

function strengthOf(p: string): { score: number; label: string; bar: string; text: string } {
  if (!p) return { score: 0, label: '', bar: 'bg-slate-200', text: 'text-slate-400' };
  let score = RULES.filter((r) => r.test(p)).length; // 0-4
  if (/[^A-Za-z0-9]/.test(p) && score === 4) score = 5; // bonus for a symbol
  if (score <= 2) return { score, label: 'Weak', bar: 'bg-rose-500', text: 'text-rose-600' };
  if (score <= 4) return { score, label: 'Good', bar: 'bg-amber-500', text: 'text-amber-600' };
  return { score, label: 'Strong', bar: 'bg-emerald-500', text: 'text-emerald-600' };
}

/* ---------- small UI pieces ---------- */

function PasswordField({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  error,
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  autoComplete: string;
  error?: string;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-semibold text-slate-800">
        {label} <span className="text-red-600">*</span>
      </label>
      <div className="relative mt-2">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`w-full rounded-lg border bg-white py-3 pl-4 pr-12 text-sm text-slate-900 placeholder-slate-400 transition focus:outline-none focus:ring-1 disabled:opacity-60 ${
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500'
              : 'border-slate-200 focus:border-red-500 focus:ring-red-500'
          }`}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
        >
          {visible ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

type Banner = { kind: 'success' | 'error'; text: string; signIn?: boolean };

export default function MyProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<{ text: string; signIn: boolean } | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [touched, setTouched] = useState(false); // show field errors after the first submit
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);

  // Load the signed-in user
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(ME_URL, { cache: 'no-store', credentials: 'same-origin', signal: controller.signal });
        if (res.status === 401) {
          setProfileError({ text: 'Your session has expired. Please sign in again.', signIn: true });
          return;
        }
        if (!res.ok) {
          setProfileError({ text: `Could not load your profile (${res.status}).`, signIn: false });
          return;
        }
        setProfile(toProfile(await res.json()));
      } catch (err) {
        if (controller.signal.aborted) return;
        setProfileError({ text: 'Could not load your profile. Check your connection and try again.', signIn: false });
      } finally {
        if (!controller.signal.aborted) setLoadingProfile(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const strength = useMemo(() => strengthOf(newPassword), [newPassword]);
  const allRulesMet = RULES.every((r) => r.test(newPassword));

  const errors = {
    old: !oldPassword ? 'Enter your current password.' : '',
    new: !newPassword
      ? 'Enter a new password.'
      : !allRulesMet
        ? 'The new password does not meet all the rules below.'
        : newPassword === oldPassword
          ? 'The new password must be different from the old one.'
          : '',
    confirm: !confirmPassword
      ? 'Confirm your new password.'
      : confirmPassword !== newPassword
        ? 'The passwords do not match.'
        : '',
  };
  const hasErrors = Boolean(errors.old || errors.new || errors.confirm);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving) return;
    setTouched(true);
    setBanner(null);
    if (hasErrors) return;

    setSaving(true);
    try {
      const res = await fetch(CHANGE_PASSWORD_URL, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ old_password: oldPassword, new_password: newPassword }),
      });

      if (res.ok) {
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTouched(false);
        setBanner({ kind: 'success', text: 'Your password has been updated.' });
        return;
      }

      if (res.status === 401) {
        setBanner({ kind: 'error', text: 'Your session has expired. Please sign in again.', signIn: true });
        return;
      }

      // FastAPI sends { detail: "..." }; accept a few other common shapes too.
      let message = '';
      try {
        const body = (await res.json()) as Raw;
        message = typeof body.detail === 'string' ? body.detail : str(body.message) || str(body.error);
      } catch {
        /* response had no JSON body */
      }
      setBanner({
        kind: 'error',
        text: message || (res.status === 400 ? 'The old password is incorrect.' : `Could not update the password (${res.status}).`),
      });
    } catch {
      setBanner({ kind: 'error', text: 'Could not reach the server. Check your connection and try again.' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-slate-50 p-4 text-slate-900 lg:p-8">
      <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">My Profile</h1>

      {profileError && (
        <div role="alert" className="mt-6 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {profileError.text}
          {profileError.signIn && (
            <>
              {' '}
              <Link href="/login" className="font-semibold underline">
                Sign in
              </Link>
            </>
          )}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[22rem_1fr]">
        {/* ---------- Profile card ---------- */}
        <section aria-label="Profile" className="h-fit rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          {loadingProfile ? (
            <div className="flex animate-pulse flex-col items-center" aria-busy="true">
              <div className="h-28 w-28 rounded-full bg-slate-200" />
              <div className="mt-5 h-5 w-32 rounded bg-slate-200" />
              <div className="mt-3 h-4 w-44 rounded bg-slate-100" />
              <div className="mt-4 h-7 w-24 rounded-full bg-slate-100" />
            </div>
          ) : profile ? (
            <div className="flex flex-col items-center text-center">
              <div
                className="flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-red-600 to-red-900 text-3xl font-bold text-white shadow-md"
                aria-hidden="true"
              >
                {initials(profile.name)}
              </div>
              <h2 className="mt-5 text-lg font-bold text-slate-900">{profile.name}</h2>
              <p className="mt-1 break-all text-sm text-slate-500">{profile.email}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1 text-sm font-medium text-red-700">
                <UserRound className="h-4 w-4" aria-hidden="true" />
                {roleLabel(profile.role)}
              </span>
            </div>
          ) : (
            <p className="text-center text-sm text-slate-500">Profile unavailable.</p>
          )}
        </section>

        {/* ---------- Change password ---------- */}
        <section aria-label="Change password" className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="border-b border-slate-200 pb-5 text-xl font-semibold text-slate-900">Change Password</h2>

          {banner && (
            <div
              role={banner.kind === 'error' ? 'alert' : 'status'}
              className={`mt-6 rounded-lg border px-4 py-3 text-sm ${
                banner.kind === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-rose-200 bg-rose-50 text-rose-800'
              }`}
            >
              {banner.text}
              {banner.signIn && (
                <>
                  {' '}
                  <Link href="/login" className="font-semibold underline">
                    Sign in
                  </Link>
                </>
              )}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
            {/* Hidden username field helps password managers save the right account */}
            <div>
              <label htmlFor="email" className="block text-sm font-semibold text-slate-800">
                Email <span className="text-red-600">*</span>
              </label>
              <input
                id="email"
                type="email"
                value={profile?.email ?? ''}
                readOnly
                disabled
                autoComplete="username"
                className="mt-2 w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500"
              />
            </div>

            <PasswordField
              id="old-password"
              label="Enter Old Password"
              value={oldPassword}
              onChange={setOldPassword}
              placeholder="Enter Old Password"
              autoComplete="current-password"
              error={touched ? errors.old : ''}
              disabled={saving}
            />

            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <PasswordField
                  id="new-password"
                  label="Enter New Password"
                  value={newPassword}
                  onChange={setNewPassword}
                  placeholder="Enter New Password"
                  autoComplete="new-password"
                  error={touched ? errors.new : ''}
                  disabled={saving}
                />

                {newPassword && (
                  <div className="mt-3" aria-live="polite">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                        <div
                          className={`h-full rounded-full transition-all ${strength.bar}`}
                          style={{ width: `${(strength.score / 5) * 100}%` }}
                        />
                      </div>
                      <span className={`text-xs font-semibold ${strength.text}`}>{strength.label}</span>
                    </div>
                  </div>
                )}

                <ul className="mt-3 space-y-1">
                  {RULES.map((r) => {
                    const ok = r.test(newPassword);
                    return (
                      <li
                        key={r.id}
                        className={`flex items-center gap-2 text-xs ${ok ? 'text-emerald-600' : 'text-slate-500'}`}
                      >
                        {ok ? (
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Circle className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {r.label}
                        <span className="sr-only">{ok ? ' (met)' : ' (not met yet)'}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <PasswordField
                id="confirm-password"
                label="Enter Confirm Password"
                value={confirmPassword}
                onChange={setConfirmPassword}
                placeholder="Enter Confirm Password"
                autoComplete="new-password"
                error={touched ? errors.confirm : ''}
                disabled={saving}
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving || !profile}
                className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-4 w-4" aria-hidden="true" />
                )}
                {saving ? 'Updating…' : 'Update Password'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}