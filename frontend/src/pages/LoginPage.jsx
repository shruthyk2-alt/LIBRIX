import React, { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Loader2,
  Lock,
  LogIn,
  RotateCcw,
  Shield,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { USE_MOCK_API } from '../lib/api';
import { resetMockDatabase } from '../lib/mockApi';
import { getRoleHomePath } from '../lib/format';
import { LibrixLogo } from '../components/LibrixLogo';
import { Modal } from '../components/UI';

const STUDENT_ID_REGEX = /^[A-Za-z0-9]{10}$/;

const DEMO_ACCOUNTS = [
  {
    label: 'Aarav Sharma',
    role: 'Student · ECE Sem 3',
    id: '1KT25EC052',
    password: 'Librix@123',
    card: 'LIB-2025-0001',
    icon: GraduationCap,
  },
  {
    label: 'Ananya Rao',
    role: 'Student · CS Sem 3',
    id: '1KT25CS041',
    password: 'Librix@123',
    card: 'LIB-2025-0002',
    icon: GraduationCap,
  },
  {
    label: 'Rahul Verma',
    role: 'Student · ME Sem 3',
    id: '1KT25ME018',
    password: 'Librix@123',
    card: 'LIB-2025-0003',
    icon: GraduationCap,
  },
  {
    label: 'Demo Librarian',
    role: 'Staff Circulation Desk',
    id: 'librarian',
    password: 'Librix@123',
    card: 'STAFF',
    icon: Users,
  },
  {
    label: 'Demo Administrator',
    role: 'System Console',
    id: 'admin',
    password: 'Librix@123',
    card: 'ADMIN',
    icon: Shield,
  },
];

export function LoginPage() {
  const { user, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedKey, setCopiedKey] = useState('');
  const [forgotOpen, setForgotOpen] = useState(false);

  const showDemoAccess =
    USE_MOCK_API ||
    import.meta.env.DEV ||
    import.meta.env.VITE_ENABLE_DEMO_ACCOUNTS === 'true';

  if (user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const cleanId = identifier.trim();
    if (!cleanId || !password) {
      setError('Please enter both your Student ID (or username) and password.');
      return;
    }

    const lower = cleanId.toLowerCase();
    const isStaffOrEmail = lower === 'librarian' || lower === 'admin' || cleanId.includes('@');
    if (!isStaffOrEmail && !STUDENT_ID_REGEX.test(cleanId)) {
      setError(
        'Student ID must be exactly 10 alphanumeric characters (letters and numbers, e.g., 1KT25EC052).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const loggedIn = await login(cleanId, password, rememberMe);
      toast.success(`Welcome back, ${loggedIn.full_name.split(' ')[0]}!`);
      navigate(getRoleHomePath(loggedIn.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickFill = (acc) => {
    setIdentifier(acc.id);
    setPassword(acc.password);
    setError('');
  };

  const handleOneClickLogin = async (acc) => {
    setError('');
    setIdentifier(acc.id);
    setPassword(acc.password);
    setSubmitting(true);
    try {
      const loggedIn = await login(acc.id, acc.password, rememberMe);
      toast.success(`Signed in as ${loggedIn.full_name} (${loggedIn.role}).`);
      navigate(getRoleHomePath(loggedIn.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Demo sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetDemo = () => {
    resetMockDatabase();
    toast.success('Demo library database reset to initial seed state.');
  };

  const handleCopy = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1500);
    } catch {
      toast.info(`Copied: ${text}`);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FC] text-[#202B3C]">
      {/* Top minimal bar */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <LibrixLogo />
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <Link to="/about" className="font-medium text-slate-600 hover:text-[#10264A]">
              About LIBRIX
            </Link>
            <Link to="/explore" className="btn-secondary py-2 text-xs">
              Browse Catalogue
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-1 items-start gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:py-14">
        {/* Login Card */}
        <div className="lg:col-span-6">
          <div className="card p-7 sm:p-9">
            <div className="mb-6">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#3978D5]">
                Your Library. One Digital Space.
              </p>
              <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#10264A]">
                Welcome to LIBRIX
              </h1>
              <p className="mt-1.5 text-sm text-slate-500">
                Your library, now smarter. Sign in to discover, reserve and manage your books.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-5 rounded-lg border border-[#D9534F]/30 bg-[#D9534F]/10 px-4 py-3 text-sm text-[#B4231E]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-identifier"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Student ID / Staff Username
                </label>
                <div className="relative">
                  <IdCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-identifier"
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="e.g. 1KT25EC052, librarian, or admin"
                    autoComplete="username"
                    className="input-field pl-10 font-mono"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Student IDs use 10 alphanumeric characters (letters &amp; numbers).
                </p>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-600"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="input-field pl-10 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between pt-0.5 text-sm">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-[#3978D5] focus:ring-[#3978D5]"
                  />
                  Remember me
                </label>
                <button
                  type="button"
                  onClick={() => setForgotOpen(true)}
                  className="text-xs font-semibold text-[#3978D5] hover:text-[#10264A]"
                >
                  Forgot password?
                </button>
              </div>

              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Sign In to LIBRIX
              </button>
            </form>

            <p className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-600">
              New student?{' '}
              <Link to="/register" className="font-semibold text-[#3978D5] hover:text-[#10264A]">
                Register with your 10-character Student ID
              </Link>
            </p>
          </div>
        </div>

        {/* Development-Only Demo Account Access Panel */}
        <div className="space-y-5 lg:col-span-6">
          {showDemoAccess ? (
            <div className="card p-6 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-md bg-[#EAF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#3978D5]">
                      {USE_MOCK_API ? 'Interactive Demo Mode' : 'Development Demo Access'}
                    </span>
                    {USE_MOCK_API && (
                      <span className="inline-flex items-center rounded-md bg-[#238653]/10 px-2 py-0.5 text-[11px] font-semibold text-[#238653]">
                        100% Standalone
                      </span>
                    )}
                  </div>
                  <h2 className="mt-1.5 text-base font-bold text-[#10264A]">
                    Pre-Seeded Demo Accounts
                  </h2>
                  <p className="text-xs text-slate-500">
                    Click <strong>Sign In</strong> for instant one-click access, or{' '}
                    <strong>Fill</strong> / copy any credentials below.
                  </p>
                </div>
                {USE_MOCK_API && (
                  <button
                    type="button"
                    onClick={handleResetDemo}
                    className="btn-secondary py-1 px-2.5 text-[11px]"
                    title="Reset in-browser demo data back to initial seed"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset Data
                  </button>
                )}
              </div>

              <div className="mt-4 space-y-2.5">
                {DEMO_ACCOUNTS.map((acc) => {
                  const Icon = acc.icon;
                  return (
                    <div
                      key={acc.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#F6F8FC] p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#10264A] ring-1 ring-slate-200">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#10264A]">{acc.label}</p>
                          <p className="text-[11px] text-slate-500">{acc.role}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs">
                            <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-[#3978D5] ring-1 ring-slate-200">
                              {acc.id}
                            </span>
                            <span className="text-slate-400">/</span>
                            <span className="rounded bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
                              {acc.password}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => handleCopy(acc.id, `id-${acc.id}`)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                          title="Copy ID / Username"
                        >
                          {copiedKey === `id-${acc.id}` ? (
                            <Check className="h-3.5 w-3.5 text-[#238653]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleQuickFill(acc)}
                          className="btn-secondary py-1.5 px-2.5 text-xs"
                        >
                          Fill
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleOneClickLogin(acc)}
                          className="btn-navy py-1.5 px-3 text-xs"
                        >
                          <LogIn className="h-3.5 w-3.5" />
                          Sign In
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="card p-7">
              <h2 className="text-lg font-bold text-[#10264A]">Smart Digital Library Management</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Sign in with your college-issued 10-character Student ID or staff username to
                access real-time copy availability, 24-hour reservations, QR Digital Library Cards,
                and circulation tracking.
              </p>
            </div>
          )}
        </div>
      </main>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Password Recovery"
        maxWidth="max-w-md"
      >
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            For college account security, password resets are handled by the Central Library
            Administrator desk.
          </p>
          {showDemoAccess && (
            <div className="rounded-lg border border-[#3978D5]/25 bg-[#EAF2FF] p-3 text-xs text-[#10264A]">
              <strong>Demo Environment Tip:</strong> All pre-seeded demo student, librarian, and
              administrator accounts use password{' '}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold">
                Librix@123
              </code>
              .
            </div>
          )}
          <div className="flex justify-end pt-2">
            <button type="button" onClick={() => setForgotOpen(false)} className="btn-primary">
              Got it
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
