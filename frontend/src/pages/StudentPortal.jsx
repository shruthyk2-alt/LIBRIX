import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookMarked,
  BookOpen,
  CalendarClock,
  CheckCheck,
  Clock,
  CreditCard,
  History,
  LayoutDashboard,
  Lightbulb,
  ListOrdered,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  User as UserIcon,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { DashboardLayout } from '../components/DashboardLayout';
import { DigitalLibraryCard } from '../components/DigitalLibraryCard';
import { BookCatalogueView } from '../components/BookCatalogueView';
import { BookDetailContent } from './BookDetailPage';
import {
  BookCover,
  ConfirmDialog,
  CountdownText,
  EmptyState,
  LoadingState,
  StatCard,
  StatusBadge,
} from '../components/UI';

function StudentOverview() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiFetch('/api/students/me/dashboard'));
    } catch (err) {
      toast.error(err.message || 'Failed to load student dashboard.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading your LIBRIX student dashboard..." />;
  if (!data) return null;

  const firstName = (user?.full_name || 'Student').split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Welcome Heading + 4 Summary Cards */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#3978D5]">
            Your Library. One Digital Space.
          </p>
          <h2 className="mt-1 text-2xl font-bold tracking-tight text-[#10264A]">
            Welcome back, {firstName}!
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {data.digital_card.department} · Semester {data.digital_card.semester} · Student ID{' '}
            <span className="font-mono font-semibold text-[#10264A]">
              {data.digital_card.student_id}
            </span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/student/explore')}
            className="btn-primary text-xs"
          >
            <BookOpen className="h-4 w-4" />
            Explore Books
          </button>
          <button
            type="button"
            onClick={() => navigate('/student/card')}
            className="btn-secondary text-xs"
          >
            <CreditCard className="h-4 w-4" />
            My Digital Card
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Currently Borrowed"
          value={data.stats.total_borrowed}
          icon={BookMarked}
          accent="royal"
        />
        <StatCard
          label="Active Reservations"
          value={data.stats.active_reservations}
          icon={Clock}
          accent="amber"
        />
        <StatCard
          label="Due Soon"
          value={data.stats.due_soon}
          icon={CalendarClock}
          accent="navy"
        />
        <StatCard
          label="Overdue Books"
          value={data.stats.overdue}
          icon={AlertTriangle}
          accent="rose"
        />
      </div>

      {/* Section 1: Digital Library Card Preview + Section 6: Upcoming Return Deadlines */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <DigitalLibraryCard card={data.digital_card} />
        </div>

        <div className="card p-5 lg:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Upcoming Return Deadlines</h3>
            <button
              type="button"
              onClick={() => navigate('/student/borrowed')}
              className="text-xs font-semibold text-[#3978D5] hover:text-[#10264A]"
            >
              View all →
            </button>
          </div>
          {data.active_borrows.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No active borrowed books right now.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.active_borrows.slice(0, 4).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{b.book_title}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      Copy #{b.accession_number} · Due {formatDate(b.due_date)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <StatusBadge status={b.display_status} />
                    <div className="mt-1">
                      <CountdownText targetIso={b.due_date} className="text-[11px]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 4 & 5: Currently Borrowed Books & Active Reservations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Currently Borrowed Books</h3>
            <button
              type="button"
              onClick={() => navigate('/student/borrowed')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Manage →
            </button>
          </div>
          {data.active_borrows.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No active borrowings.</p>
          ) : (
            <div className="space-y-3">
              {data.active_borrows.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center gap-3.5 rounded-xl border border-slate-100 bg-[#F6F8FC] p-3"
                >
                  <BookCover src={b.book_cover_url} title={b.book_title} className="h-16 w-12 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#3978D5]">
                        #{b.accession_number}
                      </span>
                      <StatusBadge status={b.display_status} />
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold text-[#10264A]">
                      {b.book_title}
                    </p>
                    <p className="text-xs text-slate-500">
                      Issued {formatDate(b.issued_at)} · Due {formatDate(b.due_date)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Active Reservations (24h Hold)</h3>
            <button
              type="button"
              onClick={() => navigate('/student/reservations')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Manage →
            </button>
          </div>
          {data.active_reservations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No active reservations. Browse the catalogue to hold an available copy.
            </p>
          ) : (
            <div className="space-y-3">
              {data.active_reservations.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-[#F6F8FC] p-3.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-[#10264A]">
                        {r.reservation_code}
                      </span>
                      <span className="font-mono text-[11px] text-[#3978D5]">
                        #{r.accession_number}
                      </span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 truncate text-sm font-semibold text-[#10264A]">
                      {r.book_title}
                    </p>
                    <p className="text-xs text-slate-500">Shelf: {r.shelf_location}</p>
                  </div>
                  <div className="shrink-0 text-right text-xs">
                    <p className="text-[10px] uppercase text-slate-400">Expires In</p>
                    <CountdownText targetIso={r.expires_at} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Recommended Books */}
      <div className="card p-6">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#3978D5]" />
            <div>
              <h3 className="text-sm font-bold text-[#10264A]">Recommended for Your Department</h3>
              <p className="text-xs text-slate-500">
                Curated titles matching {data.digital_card.department}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/explore')}
            className="text-xs font-semibold text-[#3978D5]"
          >
            Browse all →
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.recommended_books.slice(0, 3).map((book) => (
            <div
              key={book.id}
              onClick={() => navigate(`/student/books/${book.id}`)}
              className="flex cursor-pointer gap-3.5 rounded-xl border border-slate-100 bg-[#F6F8FC] p-3.5 transition-colors hover:border-[#3978D5]/40 hover:bg-[#EAF2FF]/40"
            >
              <BookCover src={book.cover_url} title={book.title} className="h-20 w-14 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3978D5]">
                  {book.category}
                </span>
                <h4 className="line-clamp-2 text-sm font-semibold text-[#10264A]">{book.title}</h4>
                <p className="truncate text-xs text-slate-500">{book.author}</p>
                <p className="mt-1 text-xs font-semibold text-[#238653]">
                  {book.available_copies} of {book.total_copies} available
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Recently Added Books */}
      <div className="card p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#10264A]">Recently Added Books</h3>
            <p className="text-xs text-slate-500">Latest additions to the LIBRIX college catalogue</p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/student/explore')}
            className="text-xs font-semibold text-[#3978D5]"
          >
            Explore catalogue →
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.recently_added_books.slice(0, 6).map((book) => (
            <div
              key={book.id}
              onClick={() => navigate(`/student/books/${book.id}`)}
              className="flex cursor-pointer gap-3.5 rounded-xl border border-slate-100 bg-white p-3.5 transition-colors hover:border-[#3978D5]/40 hover:bg-[#EAF2FF]/30"
            >
              <BookCover src={book.cover_url} title={book.title} className="h-20 w-14 shrink-0" />
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#3978D5]">
                  {book.category}
                </span>
                <h4 className="line-clamp-2 text-sm font-semibold text-[#10264A]">{book.title}</h4>
                <p className="truncate text-xs text-slate-500">{book.author}</p>
                <p className="mt-1 text-xs font-semibold text-[#238653]">
                  {book.available_copies} available
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 7 & 8: Recent Notifications & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Recent Notifications</h3>
            <button
              type="button"
              onClick={() => navigate('/student/notifications')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              View all →
            </button>
          </div>
          {data.notifications.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No notifications yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.notifications.slice(0, 4).map((n) => (
                <div key={n.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-[#10264A]">{n.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                  </div>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatDate(n.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#10264A]">
              <Activity className="h-4 w-4 text-[#3978D5]" />
              Recent Activity
            </h3>
            <button
              type="button"
              onClick={() => navigate('/student/transactions')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Full history →
            </button>
          </div>
          {data.recent_activity.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No activity recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_activity.slice(0, 5).map((a) => (
                <div key={a.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{a.title}</p>
                    <p className="text-slate-500">{a.summary}</p>
                  </div>
                  <StatusBadge status={a.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StudentDigitalCardPage() {
  const toast = useToast();
  const [card, setCard] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/students/me/qr')
      .then(setCard)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <LoadingState label="Generating your LIBRIX Digital Library Card..." />;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">My Digital Library Card</h2>
        <p className="text-sm text-slate-500">
          Your official college library pass. Download as PNG or show the QR code at the desk for
          instant book pickup verification.
        </p>
      </div>

      <DigitalLibraryCard card={card} showActions />

      <div className="card p-5 text-sm text-slate-600 space-y-2">
        <h3 className="font-semibold text-[#10264A]">How to use your Digital Library Card</h3>
        <ul className="space-y-1.5 text-xs leading-relaxed">
          <li>• Present your QR code (or Student ID {card?.student_id}) to the librarian when collecting a reserved copy.</li>
          <li>• Your QR code uses a secure verification identifier — no password or sensitive data is stored inside it.</li>
          <li>• Use the Download button above to save an offline copy to your phone or laptop.</li>
        </ul>
      </div>
    </div>
  );
}

function StudentReservations() {
  const toast = useToast();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiFetch('/api/reservations/my'));
    } catch (err) {
      toast.error(err.message || 'Failed to load reservations.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await apiFetch(`/api/reservations/${cancelTarget.id}/cancel`, { method: 'POST' });
      toast.success(`Reservation ${cancelTarget.reservation_code} cancelled.`);
      setCancelTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message || 'Failed to cancel reservation.');
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <LoadingState label="Loading your reservations..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">My Reservations</h2>
          <p className="text-sm text-slate-500">
            Reservations remain active for exactly 24 hours. Expired holds automatically return the
            physical copy to AVAILABLE.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/student/explore')}
          className="btn-primary self-start text-xs"
        >
          Reserve a Copy
        </button>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No reservations yet"
          description="Search the digital catalogue and reserve any available physical copy."
          action={
            <button
              type="button"
              onClick={() => navigate('/student/explore')}
              className="btn-primary"
            >
              Explore Books
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((res) => (
            <div key={res.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#EAF2FF] px-2 py-0.5 font-mono text-xs font-bold text-[#10264A]">
                      {res.reservation_code}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs font-semibold text-[#3978D5]">
                      Copy #{res.accession_number}
                    </span>
                    <StatusBadge status={res.status} />
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-[#10264A]">{res.book_title}</h3>
                  <p className="text-xs text-slate-500">
                    {res.book_author} · Shelf: {res.shelf_location}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-[#F6F8FC] p-3 text-xs">
                <div>
                  <span className="text-slate-500">Reserved At</span>
                  <p className="mt-0.5 font-medium text-[#10264A]">
                    {formatDateTime(res.reserved_at)}
                  </p>
                </div>
                <div>
                  <span className="text-slate-500">
                    {res.status === 'ACTIVE' ? 'Remaining Time' : 'Expiry Time'}
                  </span>
                  <p className="mt-0.5">
                    {res.status === 'ACTIVE' ? (
                      <CountdownText targetIso={res.expires_at} />
                    ) : (
                      <span className="text-slate-600">{formatDateTime(res.expires_at)}</span>
                    )}
                  </p>
                </div>
              </div>

              {res.status === 'ACTIVE' && (
                <div className="mt-4 flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500">
                    Expires: {formatDateTime(res.expires_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCancelTarget(res)}
                    className="btn-secondary py-1.5 text-xs text-[#D9534F] hover:bg-[#D9534F]/10"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel Hold
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        onClose={() => setCancelTarget(null)}
        onConfirm={handleCancel}
        loading={cancelling}
        variant="danger"
        title="Cancel Reservation"
        confirmLabel="Yes, Cancel Hold"
        message={
          cancelTarget
            ? `Cancel reservation ${cancelTarget.reservation_code} for "${cancelTarget.book_title}" (Copy #${cancelTarget.accession_number})? The physical copy will immediately become AVAILABLE.`
            : ''
        }
      />
    </div>
  );
}

function StudentBorrowedBooks() {
  const toast = useToast();
  const [borrows, setBorrows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [purchaseTarget, setPurchaseTarget] = useState(null);
  const [studentNote, setStudentNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [renewalTarget, setRenewalTarget] = useState(null);
  const [renewalDays, setRenewalDays] = useState(7);
  const [renewalReason, setRenewalReason] = useState('');
  const [submittingRenewal, setSubmittingRenewal] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setBorrows(await apiFetch('/api/borrows/my'));
    } catch (err) {
      toast.error(err.message || 'Failed to load borrowed books.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const submitPurchaseRequest = async () => {
    if (!purchaseTarget) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/purchases/request', {
        method: 'POST',
        body: {
          borrow_record_id: purchaseTarget.id,
          student_note: studentNote.trim() || undefined,
        },
      });
      toast.success(
        `Purchase request submitted for "${purchaseTarget.book_title}" (Copy #${purchaseTarget.accession_number}). Awaiting librarian verification.`
      );
      setPurchaseTarget(null);
      setStudentNote('');
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not submit purchase request.');
    } finally {
      setSubmitting(false);
    }
  };

  const submitRenewalRequest = async () => {
    if (!renewalTarget) return;
    setSubmittingRenewal(true);
    try {
      await apiFetch('/api/renewals', {
        method: 'POST',
        body: {
          borrow_record_id: renewalTarget.id,
          requested_days: Number(renewalDays) || 7,
          reason: renewalReason.trim() || undefined,
        },
      });
      toast.success(
        `Renewal request (+${renewalDays} days) submitted for "${renewalTarget.book_title}". Awaiting librarian approval.`
      );
      setRenewalTarget(null);
      setRenewalReason('');
      setRenewalDays(7);
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not submit renewal request.');
    } finally {
      setSubmittingRenewal(false);
    }
  };

  if (loading) return <LoadingState label="Loading your borrowed books..." />;

  const active = borrows.filter((b) => b.status === 'ISSUED' || b.status === 'OVERDUE');
  const closed = borrows.filter((b) => b.status === 'RETURNED' || b.status === 'PURCHASED');

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">My Borrowed Books</h2>
        <p className="text-sm text-slate-500">
          Live countdown calculated from your actual 14-day return deadline. Eligible copies may be
          requested for permanent ownership.
        </p>
      </div>

      {active.length === 0 ? (
        <EmptyState
          icon={BookMarked}
          title="No active borrowed books"
          description="Books confirmed for pickup by the librarian appear here with live return countdowns."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {active.map((rec) => (
            <div
              key={rec.id}
              className={`card p-5 ${
                rec.is_overdue ? 'border-[#D9534F]/40 bg-[#D9534F]/[0.02]' : ''
              }`}
            >
              <div className="flex gap-4">
                <BookCover
                  src={rec.book_cover_url}
                  title={rec.book_title}
                  className="h-24 w-16 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#EAF2FF] px-2 py-0.5 font-mono text-xs font-semibold text-[#10264A]">
                      Copy #{rec.accession_number}
                    </span>
                    <StatusBadge status={rec.display_status} />
                    {rec.purchase_request_status && (
                      <span className="rounded-full bg-[#10264A]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#10264A]">
                        Purchase: {rec.purchase_request_status}
                      </span>
                    )}
                    {rec.renewal_request_status && (
                      <span className="rounded-full bg-[#EAF2FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#3978D5]">
                        Renewal: {rec.renewal_request_status}
                      </span>
                    )}
                    {rec.renewal_count > 0 && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        Renewed ×{rec.renewal_count}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#10264A]">
                    {rec.book_title}
                  </h3>
                  <p className="text-xs text-slate-500">{rec.book_author}</p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#F6F8FC] p-3 text-xs">
                <div>
                  <span className="text-slate-500">Issued</span>
                  <p className="mt-0.5 font-medium text-[#10264A]">{formatDate(rec.issued_at)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Due Date</span>
                  <p className="mt-0.5 font-medium text-[#10264A]">{formatDate(rec.due_date)}</p>
                </div>
                <div>
                  <span className="text-slate-500">Countdown</span>
                  <p className="mt-0.5">
                    <CountdownText targetIso={rec.due_date} />
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                <span className="text-xs font-medium text-slate-600">
                  {rec.is_overdue
                    ? 'Overdue — please return at the library desk'
                    : `Remaining: ${Math.max(0, rec.remaining_days)} day(s)`}
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {!rec.has_pending_renewal_request && (
                    <button
                      type="button"
                      onClick={() => setRenewalTarget(rec)}
                      className="btn-secondary py-1.5 text-xs"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Request Renewal
                    </button>
                  )}
                  {rec.eligible_for_sale && !rec.has_pending_purchase_request && (
                    <button
                      type="button"
                      onClick={() => setPurchaseTarget(rec)}
                      className="btn-navy py-1.5 text-xs"
                    >
                      <ShoppingBag className="h-3.5 w-3.5" />
                      Request Purchase ({formatCurrency(rec.sale_price)})
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {closed.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-[#10264A]">Returned &amp; Purchased History</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Accession</th>
                  <th className="px-5 py-3">Issued</th>
                  <th className="px-5 py-3">Completed</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {closed.map((rec) => (
                  <tr key={rec.id}>
                    <td className="px-5 py-3 font-medium text-[#10264A]">{rec.book_title}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      #{rec.accession_number}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatDate(rec.issued_at)}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatDate(rec.returned_at)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={rec.display_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(purchaseTarget)}
        onClose={() => {
          setPurchaseTarget(null);
          setStudentNote('');
        }}
        onConfirm={submitPurchaseRequest}
        loading={submitting}
        title="Request Permanent Book Purchase"
        confirmLabel="Submit Purchase Request"
        message={
          purchaseTarget
            ? `Request to purchase "${purchaseTarget.book_title}" (Copy #${purchaseTarget.accession_number}) for ${formatCurrency(purchaseTarget.sale_price)}. Payment is verified manually at the library desk by a librarian (no online payment gateway). Once confirmed, this copy becomes SOLD and belongs permanently to you.`
            : ''
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Optional Note for Librarian
          </label>
          <textarea
            rows={2}
            value={studentNote}
            onChange={(e) => setStudentNote(e.target.value)}
            placeholder="e.g. Visiting the circulation desk today to settle payment"
            className="input-field"
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(renewalTarget)}
        onClose={() => {
          setRenewalTarget(null);
          setRenewalReason('');
        }}
        onConfirm={submitRenewalRequest}
        loading={submittingRenewal}
        title="Request Borrowing Extension (Renewal)"
        confirmLabel="Submit Renewal Request"
        message={
          renewalTarget
            ? `Request an extension for "${renewalTarget.book_title}" (Copy #${renewalTarget.accession_number}, currently due ${formatDate(renewalTarget.due_date)}). Renewals are reviewed by a librarian and respect waiting-list priority.`
            : ''
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Extension Duration
            </label>
            <select
              value={renewalDays}
              onChange={(e) => setRenewalDays(Number(e.target.value))}
              className="input-field"
            >
              <option value={7}>7 Days (Standard Extension)</option>
              <option value={14}>14 Days</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Reason (optional)
            </label>
            <textarea
              rows={2}
              value={renewalReason}
              onChange={(e) => setRenewalReason(e.target.value)}
              placeholder="e.g. Preparing for upcoming lab examination"
              className="input-field"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

function StudentWaitingList({ onActivity }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setEntries(await apiFetch('/api/waitlist/my'));
    } catch (err) {
      toast.error(err.message || 'Failed to load waiting list.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const claimOffer = async (entry) => {
    setBusyId(entry.id);
    try {
      const res = await apiFetch(`/api/waitlist/${entry.id}/claim`, { method: 'POST' });
      toast.success(
        `Offer claimed! Copy #${res.accession_number} is now reserved for 24 hours (${res.reservation_code}).`
      );
      await load();
      if (onActivity) onActivity();
      navigate('/student/reservations');
    } catch (err) {
      toast.error(err.message || 'Could not claim waiting-list offer.');
    } finally {
      setBusyId(null);
    }
  };

  const leaveQueue = async (entry) => {
    setBusyId(entry.id);
    try {
      await apiFetch(`/api/waitlist/${entry.id}/cancel`, { method: 'POST' });
      toast.success(`Removed from waiting list for "${entry.book_title}".`);
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not leave waiting list.');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingState label="Loading your waiting list..." />;

  const active = entries.filter((e) => e.status === 'WAITING' || e.status === 'OFFERED');
  const history = entries.filter((e) => e.status !== 'WAITING' && e.status !== 'OFFERED');

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Smart Waiting List</h2>
          <p className="text-sm text-slate-500">
            Track your fair-order queue position for unavailable titles and claim priority copy
            offers before they expire.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/student/explore')}
          className="btn-primary self-start text-xs"
        >
          Browse Catalogue
        </button>
      </div>

      {active.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title="You are not on any waiting lists"
          description="When all copies of a book are issued or reserved, open its detail page and click Join Waiting List."
          action={
            <button
              type="button"
              onClick={() => navigate('/student/explore')}
              className="btn-secondary"
            >
              Explore Books
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {active.map((entry) => (
            <div
              key={entry.id}
              className={`card p-5 ${
                entry.status === 'OFFERED' ? 'border-[#238653]/40 bg-[#238653]/[0.03]' : ''
              }`}
            >
              <div className="flex gap-4">
                <BookCover
                  src={entry.book_cover_url}
                  title={entry.book_title}
                  className="h-24 w-16 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={entry.status} />
                    {entry.queue_position && (
                      <span className="rounded bg-[#EAF2FF] px-2 py-0.5 font-mono text-xs font-bold text-[#10264A]">
                        Queue #{entry.queue_position}
                      </span>
                    )}
                    {entry.offered_accession_number && (
                      <span className="rounded bg-[#238653]/10 px-2 py-0.5 font-mono text-xs font-semibold text-[#238653]">
                        Offered Copy #{entry.offered_accession_number}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#10264A]">
                    {entry.book_title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {entry.book_author} · {entry.book_category}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Joined: {formatDateTime(entry.created_at)}
                  </p>
                </div>
              </div>

              {entry.status === 'OFFERED' && entry.offer_expires_at && (
                <div className="mt-4 rounded-xl border border-[#238653]/25 bg-white p-3 text-xs">
                  <p className="font-semibold text-[#238653]">
                    Priority Copy Available — Claim before timer expires!
                  </p>
                  <p className="mt-1 text-slate-600">
                    Window remaining: <CountdownText targetIso={entry.offer_expires_at} />
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3">
                {entry.status === 'OFFERED' && (
                  <button
                    type="button"
                    disabled={busyId === entry.id}
                    onClick={() => claimOffer(entry)}
                    className="btn-primary py-1.5 text-xs"
                  >
                    {busyId === entry.id ? 'Claiming...' : 'Claim 24-Hour Reservation'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === entry.id}
                  onClick={() => leaveQueue(entry)}
                  className="btn-secondary py-1.5 text-xs text-[#D9534F] hover:bg-[#D9534F]/10"
                >
                  Leave Queue
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {history.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-[#10264A]">Waiting-List History</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Joined</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {history.map((e) => (
                  <tr key={e.id}>
                    <td className="px-5 py-3 font-medium text-[#10264A]">{e.book_title}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(e.created_at)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentBookSuggestions() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ title: '', author: '', isbn: '', reason: '' });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiFetch('/api/suggestions/my'));
    } catch (err) {
      toast.error(err.message || 'Failed to load suggestions.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/suggestions', {
        method: 'POST',
        body: {
          title: form.title,
          author: form.author,
          isbn: form.isbn.trim() || undefined,
          reason: form.reason,
        },
      });
      toast.success('Book suggestion submitted to the library acquisition team!');
      setForm({ title: '', author: '', isbn: '', reason: '' });
      await load();
    } catch (err) {
      toast.error(err.message || 'Could not submit suggestion.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="lg:col-span-5">
        <div className="card p-6">
          <div className="flex items-center gap-2">
            <Lightbulb className="h-5 w-5 text-[#3978D5]" />
            <h2 className="text-base font-bold text-[#10264A]">Suggest a New Book</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Recommend textbooks, references, or titles you would like the college library to acquire.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Book Title *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g. Computer Organization and Design"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Author *</label>
              <input
                type="text"
                required
                minLength={2}
                value={form.author}
                onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                placeholder="e.g. David A. Patterson, John L. Hennessy"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                ISBN (optional)
              </label>
              <input
                type="text"
                value={form.isbn}
                onChange={(e) => setForm((p) => ({ ...p, isbn: e.target.value }))}
                placeholder="e.g. 978-0128201091"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Reason for Suggestion *
              </label>
              <textarea
                rows={3}
                required
                minLength={5}
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="How will this book help students or coursework?"
                className="input-field"
              />
            </div>
            <button type="submit" disabled={saving} className="btn-primary w-full">
              {saving ? 'Submitting...' : 'Submit Book Suggestion'}
            </button>
          </form>
        </div>
      </div>

      <div className="lg:col-span-7">
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <h3 className="text-sm font-bold text-[#10264A]">My Submitted Suggestions ({items.length})</h3>
          </div>
          {loading ? (
            <LoadingState label="Loading your suggestions..." />
          ) : items.length === 0 ? (
            <EmptyState
              icon={Lightbulb}
              title="No suggestions yet"
              description="Submit your first recommendation using the form on the left."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {items.map((s) => (
                <div key={s.id} className="p-4 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#10264A]">{s.title}</h4>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-xs text-slate-600">
                    by {s.author} {s.isbn ? `· ISBN ${s.isbn}` : ''}
                  </p>
                  <p className="text-xs text-slate-500">{s.reason}</p>
                  {s.librarian_note && (
                    <p className="rounded-lg bg-[#EAF2FF]/60 px-3 py-2 text-xs text-[#10264A]">
                      <strong>Librarian Note:</strong> {s.librarian_note}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-400">Submitted {formatDateTime(s.created_at)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StudentNotifications({ onReadChange }) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await apiFetch('/api/notifications'));
    } catch (err) {
      toast.error(err.message || 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const markRead = async (id) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      if (onReadChange) onReadChange();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const markAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      toast.success('All notifications marked as read.');
      if (onReadChange) onReadChange();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading) return <LoadingState label="Loading notifications..." />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Notifications</h2>
          <p className="text-sm text-slate-500">
            Reservation alerts, return reminders, overdue notices, and purchase confirmations.
          </p>
        </div>
        {items.some((i) => !i.is_read) && (
          <button type="button" onClick={markAllRead} className="btn-secondary text-xs">
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="All caught up"
          description="You have no notifications right now."
        />
      ) : (
        <div className="card divide-y divide-slate-100">
          {items.map((n) => (
            <div
              key={n.id}
              className={`flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center ${
                n.is_read ? 'bg-white' : 'bg-[#EAF2FF]/45'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {!n.is_read && <span className="h-2 w-2 rounded-full bg-[#3978D5]" />}
                  <h4 className="text-sm font-semibold text-[#10264A]">{n.title}</h4>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                    {n.type}
                  </span>
                </div>
                <p className="text-sm text-slate-600">{n.message}</p>
                <p className="text-xs text-slate-400">{formatDateTime(n.created_at)}</p>
              </div>
              {!n.is_read && (
                <button
                  type="button"
                  onClick={() => markRead(n.id)}
                  className="btn-secondary self-start py-1.5 text-xs sm:self-center"
                >
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StudentTransactions() {
  const toast = useToast();
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch(`/api/borrows/transactions?event_type=${filter}`)
      .then(setEvents)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [filter, toast]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Transaction History</h2>
          <p className="text-sm text-slate-500">
            Traceable record of your reservations, book issues, returns, and purchases.
          </p>
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="input-field w-auto"
        >
          <option value="ALL">All Events</option>
          <option value="RESERVATION">Reservations</option>
          <option value="ISSUED">Issues</option>
          <option value="RETURNED">Returns</option>
          <option value="SALE">Purchases</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : events.length === 0 ? (
        <EmptyState
          icon={History}
          title="No transactions recorded"
          description="Your library activity will be tracked automatically here."
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Date &amp; Time</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Copy #</th>
                  <th className="px-5 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(ev.timestamp)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={ev.status} />
                    </td>
                    <td className="px-5 py-3 font-medium text-[#10264A]">{ev.book_title}</td>
                    <td className="px-5 py-3 font-mono text-xs text-slate-600">
                      #{ev.accession_number}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{ev.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function StudentProfile() {
  const { user } = useAuth();
  const toast = useToast();
  const [card, setCard] = useState(null);
  const [pwForm, setPwForm] = useState({
    current_password: '',
    new_password: '',
    confirm_password: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiFetch('/api/students/me/qr')
      .then(setCard)
      .catch(() => {});
  }, []);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: pwForm,
      });
      toast.success('Password updated successfully.');
      setPwForm({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      toast.error(err.message || 'Could not update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <DigitalLibraryCard card={card} showActions />
        <div className="card p-6">
          <h3 className="text-base font-bold text-[#10264A]">Student Profile Details</h3>
          <dl className="mt-4 grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Full Name</dt>
              <dd className="mt-0.5 font-medium text-[#10264A]">{user?.full_name}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Email</dt>
              <dd className="mt-0.5 font-medium text-[#10264A]">{user?.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Student ID</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#10264A]">
                {user?.student_profile?.usn}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Digital Card ID</dt>
              <dd className="mt-0.5 font-mono font-semibold text-[#3978D5]">
                {user?.student_profile?.digital_card_id}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Department</dt>
              <dd className="mt-0.5 font-medium text-[#10264A]">
                {user?.student_profile?.department}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Semester &amp; Phone</dt>
              <dd className="mt-0.5 font-medium text-[#10264A]">
                Semester {user?.student_profile?.semester} · {user?.phone || '—'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="lg:col-span-5">
        <div className="card p-6">
          <h3 className="text-base font-bold text-[#10264A]">Change Password</h3>
          <p className="mt-1 text-xs text-slate-500">
            Update your LIBRIX account password at any time.
          </p>
          <form onSubmit={handlePasswordChange} className="mt-4 space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Current Password
              </label>
              <input
                type="password"
                required
                value={pwForm.current_password}
                onChange={(e) => setPwForm((p) => ({ ...p, current_password: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                New Password (min 8 chars)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.new_password}
                onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Confirm New Password
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={pwForm.confirm_password}
                onChange={(e) => setPwForm((p) => ({ ...p, confirm_password: e.target.value }))}
                className="input-field"
              />
            </div>
            <button type="submit" disabled={saving} className="btn-primary w-full">
              {saving ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function StudentPortal() {
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(() => {
    apiFetch('/api/notifications?unread_only=true')
      .then((list) => setUnreadCount(list.length))
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread]);

  const navItems = [
    { to: '/student', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/student/card', label: 'My Digital Card', icon: CreditCard },
    { to: '/student/explore', label: 'Explore Books', icon: BookOpen },
    { to: '/student/reservations', label: 'My Reservations', icon: Clock },
    { to: '/student/borrowed', label: 'My Borrowed Books', icon: BookMarked },
    { to: '/student/waitlist', label: 'Waiting List', icon: ListOrdered },
    { to: '/student/suggestions', label: 'Book Suggestions', icon: Lightbulb },
    { to: '/student/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
    { to: '/student/transactions', label: 'Transaction History', icon: History },
    { to: '/student/profile', label: 'My Profile', icon: UserIcon },
  ];

  return (
    <DashboardLayout title="Student Portal" roleBadge="Student Account" navItems={navItems}>
      <Routes>
        <Route index element={<StudentOverview />} />
        <Route path="card" element={<StudentDigitalCardPage />} />
        <Route path="explore" element={<BookCatalogueView />} />
        <Route path="books/:bookId" element={<BookDetailContent onReserved={refreshUnread} />} />
        <Route path="reservations" element={<StudentReservations />} />
        <Route path="borrowed" element={<StudentBorrowedBooks />} />
        <Route path="waitlist" element={<StudentWaitingList onActivity={refreshUnread} />} />
        <Route path="suggestions" element={<StudentBookSuggestions />} />
        <Route
          path="notifications"
          element={<StudentNotifications onReadChange={refreshUnread} />}
        />
        <Route path="transactions" element={<StudentTransactions />} />
        <Route path="profile" element={<StudentProfile />} />
      </Routes>
    </DashboardLayout>
  );
}
