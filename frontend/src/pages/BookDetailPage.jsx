import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Hash,
  ListOrdered,
  MapPin,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatCurrency, formatDateTime } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { LibrixLogo } from '../components/LibrixLogo';
import {
  BookCover,
  ConfirmDialog,
  LoadingState,
  Modal,
  StatusBadge,
} from '../components/UI';

export function BookDetailContent({ onReserved }) {
  const { bookId } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [book, setBook] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirmCopy, setConfirmCopy] = useState(null);
  const [reserving, setReserving] = useState(false);
  const [confirmedReservation, setConfirmedReservation] = useState(null);
  const [joiningWaitlist, setJoiningWaitlist] = useState(false);

  const loadBook = useCallback(async () => {
    setLoading(true);
    try {
      setBook(await apiFetch(`/api/books/${bookId}`));
    } catch (err) {
      toast.error(err.message || 'Book not found.');
    } finally {
      setLoading(false);
    }
  }, [bookId, toast]);

  useEffect(() => {
    loadBook();
  }, [loadBook]);

  const handleReserveClick = (copy) => {
    if (!user) {
      toast.info('Please sign in with your Student ID to reserve this physical copy.');
      navigate('/');
      return;
    }
    if (user.role !== 'STUDENT') {
      toast.info('Reservations are created by student accounts.');
      return;
    }
    setConfirmCopy(copy);
  };

  const confirmReservation = async () => {
    if (!confirmCopy) return;
    setReserving(true);
    try {
      const res = await apiFetch('/api/reservations', {
        method: 'POST',
        body: { book_copy_id: confirmCopy.id },
      });
      setConfirmCopy(null);
      setConfirmedReservation(res);
      toast.success(`Copy #${res.accession_number} reserved for 24 hours!`);
      await loadBook();
      if (onReserved) onReserved(res);
    } catch (err) {
      toast.error(err.message || 'Could not complete reservation.');
    } finally {
      setReserving(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!user) {
      toast.info('Please sign in with your Student ID to join the waiting list.');
      navigate('/');
      return;
    }
    if (user.role !== 'STUDENT') {
      toast.info('Waiting list entries are created by student accounts.');
      return;
    }
    setJoiningWaitlist(true);
    try {
      const entry = await apiFetch('/api/waitlist', {
        method: 'POST',
        body: { book_id: book.id },
      });
      toast.success(
        `Joined waiting list for "${book.title}"! Your queue position is #${entry.queue_position}.`
      );
      await loadBook();
      if (onReserved) onReserved(entry);
    } catch (err) {
      toast.error(err.message || 'Could not join waiting list.');
    } finally {
      setJoiningWaitlist(false);
    }
  };

  if (loading) return <LoadingState label="Loading book details & physical copies..." />;
  if (!book) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-slate-600">This book could not be found.</p>
        <button type="button" onClick={() => navigate(-1)} className="btn-secondary mt-4">
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate(user?.role === 'STUDENT' ? '/student/explore' : '/explore')}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#10264A]"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Catalogue
      </button>

      {/* Book Header Card */}
      <div className="card p-6 sm:p-7">
        <div className="flex flex-col gap-6 sm:flex-row">
          <BookCover src={book.cover_url} title={book.title} className="h-52 w-36 shrink-0" />
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-[#EAF2FF] px-2.5 py-1 text-xs font-semibold text-[#10264A]">
                <Tag className="h-3.5 w-3.5 text-[#3978D5]" />
                {book.category}
              </span>
              {book.eligible_for_sale && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#238653]/10 px-2.5 py-1 text-xs font-semibold text-[#238653]">
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Purchase Eligible ({formatCurrency(book.sale_price)})
                </span>
              )}
            </div>

            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#10264A]">{book.title}</h1>
              <p className="mt-1 text-sm font-medium text-slate-600">by {book.author}</p>
            </div>

            {book.description && (
              <p className="text-sm leading-relaxed text-slate-600">{book.description}</p>
            )}

            <dl className="grid grid-cols-2 gap-3 rounded-xl bg-[#F6F8FC] p-4 text-xs sm:grid-cols-4">
              <div>
                <dt className="text-slate-500">ISBN</dt>
                <dd className="mt-0.5 font-mono font-semibold text-[#10264A]">{book.isbn}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Publisher</dt>
                <dd className="mt-0.5 font-medium text-[#10264A]">{book.publisher}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Edition</dt>
                <dd className="mt-0.5 font-medium text-[#10264A]">{book.edition}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Availability</dt>
                <dd className="mt-0.5 font-bold text-[#238653]">
                  {book.available_copies} of {book.total_copies} Available
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Smart Waiting List Banner when no copies are currently available */}
      {book.available_copies === 0 && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[#D99A32]/35 bg-[#D99A32]/10 p-5 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-[#9E6A12]" />
              <h3 className="text-sm font-bold text-[#10264A]">
                All Physical Copies Currently Unavailable
              </h3>
            </div>
            <p className="text-xs text-slate-700">
              Join the fair-order Smart Waiting List ({book.waiting_list_count || 0} student
              {book.waiting_list_count === 1 ? '' : 's'} currently in queue). You will receive an
              instant notification and priority reservation window as soon as a copy returns.
            </p>
          </div>
          <button
            type="button"
            disabled={joiningWaitlist}
            onClick={handleJoinWaitlist}
            className="btn-navy shrink-0 py-2 text-xs"
          >
            <ListOrdered className="h-4 w-4" />
            {joiningWaitlist ? 'Joining Queue...' : 'Join Waiting List'}
          </button>
        </div>
      )}

      {/* Physical Copies Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-col justify-between gap-2 border-b border-slate-100 px-6 py-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-bold text-[#10264A]">
              Individual Physical Copies ({book.copies.length})
            </h2>
            <p className="text-xs text-slate-500">
              Select a specific AVAILABLE accession number to hold for 24 hours.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EAF2FF] px-3 py-1.5 text-xs font-semibold text-[#10264A]">
            <Clock className="h-3.5 w-3.5 text-[#3978D5]" />
            24-Hour Automated Hold
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {book.copies.map((copy) => (
            <div
              key={copy.id}
              className="flex flex-col justify-between gap-4 px-6 py-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1 font-mono text-sm font-bold text-[#10264A]">
                    <Hash className="h-3.5 w-3.5 text-[#3978D5]" />
                    {copy.accession_number}
                  </span>
                  <StatusBadge status={copy.status} />
                  {copy.eligible_for_sale && (
                    <span className="rounded bg-[#238653]/10 px-2 py-0.5 text-[11px] font-semibold text-[#238653]">
                      Eligible to Buy · {formatCurrency(copy.sale_price ?? book.sale_price)}
                    </span>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="inline-flex items-center gap-1 rounded-md bg-[#F6F8FC] px-2 py-0.5 font-medium text-[#10264A] ring-1 ring-slate-200">
                    <MapPin className="h-3 w-3 text-[#3978D5]" />
                    {copy.building || 'Main Library'}
                  </span>
                  <span className="rounded-md bg-[#F6F8FC] px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                    Floor {copy.floor || '1'}
                  </span>
                  <span className="rounded-md bg-[#F6F8FC] px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                    Block {copy.block || 'A'}
                  </span>
                  <span className="rounded-md bg-[#F6F8FC] px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                    Rack {copy.rack || '01'}
                  </span>
                  <span className="rounded-md bg-[#F6F8FC] px-2 py-0.5 text-slate-600 ring-1 ring-slate-200">
                    Shelf {copy.shelf || '01'}
                  </span>
                  <StatusBadge status={copy.condition} />
                </div>
              </div>

              <div>
                {copy.status === 'AVAILABLE' ? (
                  <button
                    type="button"
                    onClick={() => handleReserveClick(copy)}
                    className="btn-primary py-2 text-xs"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Reserve This Copy
                  </button>
                ) : (
                  <span className="text-xs font-medium text-slate-400">
                    Not reservable ({copy.status})
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(confirmCopy)}
        onClose={() => setConfirmCopy(null)}
        onConfirm={confirmReservation}
        loading={reserving}
        title="Confirm Physical Copy Reservation"
        confirmLabel="Confirm 24-Hour Reservation"
        message={
          confirmCopy
            ? `Reserve physical copy #${confirmCopy.accession_number} of "${book.title}"? Your reservation begins immediately and remains active for exactly 24 hours. Please present your Digital Library Card QR at the library desk to collect it before expiry.`
            : ''
        }
      />

      {/* Reservation Confirmed Receipt Modal */}
      <Modal
        open={Boolean(confirmedReservation)}
        onClose={() => setConfirmedReservation(null)}
        title="Reservation Confirmed!"
        subtitle="Present your Digital Library Card at the desk within 24 hours"
        maxWidth="max-w-md"
      >
        {confirmedReservation && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#238653]/25 bg-[#238653]/5 p-4 text-xs space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-500">Reservation ID</span>
                <span className="font-mono font-bold text-[#10264A]">
                  {confirmedReservation.reservation_code}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Book Title</span>
                <span className="font-semibold text-[#10264A] text-right">
                  {confirmedReservation.book_title}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Accession Number</span>
                <span className="font-mono font-bold text-[#3978D5]">
                  #{confirmedReservation.accession_number}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Expires At</span>
                <span className="font-semibold text-[#10264A]">
                  {formatDateTime(confirmedReservation.expires_at)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmedReservation(null)}
                className="btn-secondary"
              >
                Stay Here
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmedReservation(null);
                  navigate('/student/reservations');
                }}
                className="btn-primary"
              >
                View My Reservations
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function PublicBookDetailPage() {
  return (
    <div className="min-h-screen bg-[#F6F8FC]">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <LibrixLogo />
          </Link>
          <Link to="/" className="btn-primary py-2 text-xs">
            Sign In
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <BookDetailContent />
      </main>
    </div>
  );
}
