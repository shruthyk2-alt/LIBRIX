import React, { useEffect, useState } from 'react';
import { AlertTriangle, BookOpen, Loader2, X } from 'lucide-react';
import { formatCountdown } from '../lib/format';

export function StatusBadge({ status }) {
  const s = String(status || '').toUpperCase();
  const styles = {
    AVAILABLE: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    ACTIVE: 'bg-[#3978D5]/10 text-[#3978D5] ring-[#3978D5]/25',
    RESERVED: 'bg-[#D99A32]/15 text-[#9E6A12] ring-[#D99A32]/30',
    'DUE SOON': 'bg-[#D99A32]/15 text-[#9E6A12] ring-[#D99A32]/30',
    ISSUED: 'bg-[#EAF2FF] text-[#10264A] ring-[#3978D5]/30',
    FULFILLED: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    COLLECTED: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    RETURNED: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    OVERDUE: 'bg-[#D9534F]/10 text-[#D9534F] ring-[#D9534F]/25',
    EXPIRED: 'bg-slate-100 text-slate-600 ring-slate-400/25',
    CANCELLED: 'bg-slate-100 text-slate-600 ring-slate-400/25',
    MAINTENANCE: 'bg-slate-200 text-slate-700 ring-slate-400/30',
    SOLD: 'bg-[#10264A]/10 text-[#10264A] ring-[#10264A]/25',
    PURCHASED: 'bg-[#10264A]/10 text-[#10264A] ring-[#10264A]/25',
    PENDING: 'bg-[#D99A32]/15 text-[#9E6A12] ring-[#D99A32]/30',
    APPROVED: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    REJECTED: 'bg-[#D9534F]/10 text-[#D9534F] ring-[#D9534F]/25',
    WAITING: 'bg-[#D99A32]/15 text-[#9E6A12] ring-[#D99A32]/30',
    OFFERED: 'bg-[#238653]/15 text-[#238653] ring-[#238653]/30',
    ADDED_TO_INVENTORY: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    GOOD: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    MINOR_DAMAGE: 'bg-[#D99A32]/15 text-[#9E6A12] ring-[#D99A32]/30',
    DAMAGED: 'bg-[#D9534F]/10 text-[#D9534F] ring-[#D9534F]/25',
    STUDENT: 'bg-[#EAF2FF] text-[#3978D5] ring-[#3978D5]/25',
    LIBRARIAN: 'bg-[#238653]/10 text-[#238653] ring-[#238653]/25',
    ADMIN: 'bg-[#10264A]/10 text-[#10264A] ring-[#10264A]/25',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${
        styles[s] || 'bg-slate-100 text-slate-700 ring-slate-400/25'
      }`}
    >
      {s.replace(/_/g, ' ')}
    </span>
  );
}

export function BookCover({ src, title, className = 'h-32 w-24' }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-[#EAF2FF] p-2 text-center text-[#10264A] ${className}`}
      >
        <BookOpen className="h-6 w-6 text-[#3978D5]" />
        <span className="mt-1.5 line-clamp-2 text-[10px] font-semibold leading-tight">
          {title || 'LIBRIX'}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={title || 'Book cover'}
      onError={() => setFailed(true)}
      className={`rounded-lg border border-slate-200 object-cover ${className}`}
    />
  );
}

export function StatCard({ label, value, subtext, icon: Icon, accent = 'royal' }) {
  const accents = {
    royal: 'bg-[#EAF2FF] text-[#3978D5]',
    navy: 'bg-[#10264A]/10 text-[#10264A]',
    emerald: 'bg-[#238653]/10 text-[#238653]',
    amber: 'bg-[#D99A32]/15 text-[#B47A16]',
    rose: 'bg-[#D9534F]/10 text-[#D9534F]',
    violet: 'bg-[#10264A]/10 text-[#10264A]',
  };
  return (
    <div className="card p-5 transition-shadow hover:shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#10264A]">{value}</p>
          {subtext && <p className="mt-1 text-xs text-slate-500">{subtext}</p>}
        </div>
        {Icon && (
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              accents[accent] || accents.royal
            }`}
          >
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}

export function CountdownText({ targetIso, className = '' }) {
  const [info, setInfo] = useState(() => formatCountdown(targetIso));

  useEffect(() => {
    setInfo(formatCountdown(targetIso));
    const id = setInterval(() => {
      setInfo(formatCountdown(targetIso));
    }, 1000);
    return () => clearInterval(id);
  }, [targetIso]);

  return (
    <span
      className={`${
        info.expired ? 'font-semibold text-[#D9534F]' : 'font-medium text-[#10264A]'
      } ${className}`}
    >
      {info.text}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-white px-6 py-12 text-center">
      {Icon && (
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#EAF2FF] text-[#3978D5]">
          <Icon className="h-6 w-6" />
        </div>
      )}
      <h3 className="text-sm font-semibold text-[#10264A]">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = 'Loading data...' }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-500">
      <Loader2 className="h-7 w-7 animate-spin text-[#3978D5]" />
      <p className="mt-3 text-sm">{label}</p>
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children, maxWidth = 'max-w-lg' }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#10264A]/50 p-4 backdrop-blur-xs">
      <div
        className={`w-full ${maxWidth} max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl`}
      >
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-[#10264A]">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  variant = 'primary',
  loading = false,
  children,
}) {
  if (!open) return null;
  const btnClass =
    variant === 'danger' ? 'btn-danger' : variant === 'success' ? 'btn-success' : 'btn-primary';

  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <div className="space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              variant === 'danger'
                ? 'bg-[#D9534F]/10 text-[#D9534F]'
                : 'bg-[#EAF2FF] text-[#3978D5]'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <p className="text-sm leading-relaxed text-slate-600">{message}</p>
        </div>
        {children}
        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" onClick={onClose} className="btn-secondary" disabled={loading}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={btnClass} disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
