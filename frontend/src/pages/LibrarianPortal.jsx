import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookCheck,
  BookOpen,
  BookPlus,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  Download,
  Edit3,
  Hash,
  History,
  Layers,
  LayoutDashboard,
  Lightbulb,
  ListOrdered,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  Users,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { DashboardLayout } from '../components/DashboardLayout';
import { QRScannerModal } from '../components/QRScannerModal';
import {
  ConfirmDialog,
  CountdownText,
  EmptyState,
  LoadingState,
  Modal,
  StatCard,
  StatusBadge,
} from '../components/UI';

const CHART_COLORS = ['#238653', '#3978D5', '#D99A32', '#10264A', '#64748B'];

function LibrarianOverview() {
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await apiFetch('/api/dashboard/librarian'));
    } catch (err) {
      toast.error(err.message || 'Failed to load librarian overview.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) return <LoadingState label="Loading circulation desk overview..." />;
  if (!data) return null;

  const s = data.stats;
  return (
    <div className="space-y-6">
      {/* 7 Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Book Titles" value={s.total_book_titles} icon={BookOpen} accent="navy" />
        <StatCard
          label="Total Physical Copies"
          value={s.total_physical_copies}
          icon={Layers}
          accent="royal"
        />
        <StatCard
          label="Available Copies"
          value={s.available_copies}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatCard label="Reserved Copies" value={s.reserved_copies} icon={Clock} accent="amber" />
        <StatCard label="Issued Copies" value={s.issued_copies} icon={BookCheck} accent="royal" />
        <StatCard label="Overdue Books" value={s.overdue_books} icon={AlertTriangle} accent="rose" />
        <StatCard label="Sold Copies" value={s.sold_copies} icon={ShoppingBag} accent="navy" />
        <StatCard
          label="Pending Purchases"
          value={s.pending_purchase_requests}
          icon={ShoppingBag}
          accent="amber"
        />
      </div>

      {/* Section 1 & 2: Pending Pickups & Recent Reservations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#10264A]">Pending Pickups</h3>
              <p className="text-xs text-slate-500">Active 24-hour holds awaiting handover</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/librarian/reservations')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Confirm pickups →
            </button>
          </div>
          {data.active_reservations.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No pending pickups.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.active_reservations.map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">
                      {r.book_title}{' '}
                      <span className="font-mono text-[#3978D5]">(#{r.accession_number})</span>
                    </p>
                    <p className="text-slate-500">
                      {r.student_name} ({r.student_usn}) · {r.reservation_code}
                    </p>
                  </div>
                  <CountdownText targetIso={r.expires_at} className="shrink-0 text-xs" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#10264A]">Recent Reservations</h3>
              <p className="text-xs text-slate-500">Latest reservation status updates</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/librarian/reservations')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              View all →
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {(data.recent_reservations || []).slice(0, 5).map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                <div className="min-w-0">
                  <p className="truncate font-medium text-[#10264A]">{r.book_title}</p>
                  <p className="text-slate-500">
                    {r.student_name} · #{r.accession_number}
                  </p>
                </div>
                <StatusBadge status={r.status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 3, 4 & 5: Recent Issues, Upcoming Due Dates, Overdue Books */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="card p-5">
          <h3 className="mb-3 text-sm font-bold text-[#10264A]">Recent Book Issues</h3>
          <div className="divide-y divide-slate-100">
            {(data.recent_issues || []).slice(0, 5).map((b) => (
              <div key={b.id} className="py-2.5 text-xs">
                <p className="truncate font-semibold text-[#10264A]">{b.book_title}</p>
                <p className="text-slate-500">
                  {b.student_name} · #{b.accession_number} · {formatDate(b.issued_at)}
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="mb-3 text-sm font-bold text-[#10264A]">Upcoming Due Dates</h3>
          {(data.upcoming_due_dates || []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">None due within 5 days.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.upcoming_due_dates.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{b.book_title}</p>
                    <p className="text-slate-500">
                      {b.student_name} · #{b.accession_number}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#9E6A12]">
                    {formatDate(b.due_date)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Overdue Books</h3>
            <button
              type="button"
              onClick={() => navigate('/librarian/return')}
              className="text-xs font-semibold text-[#D9534F]"
            >
              Returns →
            </button>
          </div>
          {data.overdue_records.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#238653]">No overdue books.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.overdue_records.map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{b.book_title}</p>
                    <p className="text-slate-500">
                      {b.student_name} · #{b.accession_number}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold text-[#D9534F]">
                    Due {formatDate(b.due_date)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 6 & 7: Pending Purchase Requests & Recent Returns */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Pending Purchase Requests</h3>
            <button
              type="button"
              onClick={() => navigate('/librarian/purchases')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Review →
            </button>
          </div>
          {data.pending_purchase_requests.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No pending purchase requests.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.pending_purchase_requests.map((pr) => (
                <div key={pr.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-[#10264A]">
                      {pr.book_title}{' '}
                      <span className="font-mono text-slate-500">(#{pr.accession_number})</span>
                    </p>
                    <p className="text-slate-500">
                      {pr.student_name} ({pr.student_usn}) · {formatCurrency(pr.requested_price)}
                    </p>
                  </div>
                  <StatusBadge status={pr.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <h3 className="mb-3 text-sm font-bold text-[#10264A]">Recent Returns</h3>
          {(data.recent_returns || []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No returns recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recent_returns.slice(0, 5).map((b) => (
                <div key={b.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{b.book_title}</p>
                    <p className="text-slate-500">
                      {b.student_name} · #{b.accession_number}
                    </p>
                  </div>
                  <span className="shrink-0 text-slate-500">{formatDate(b.returned_at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Section 8 & 9: Pending Renewal Requests & Waiting List / Suggestions */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">Pending Renewal Requests</h3>
            <button
              type="button"
              onClick={() => navigate('/librarian/renewals')}
              className="text-xs font-semibold text-[#3978D5]"
            >
              Review ({data.stats.pending_renewal_requests || 0}) →
            </button>
          </div>
          {(data.pending_renewal_requests || []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No pending renewal requests.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.pending_renewal_requests.slice(0, 5).map((rr) => (
                <div key={rr.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">
                      {rr.book_title}{' '}
                      <span className="font-mono text-slate-500">(#{rr.accession_number})</span>
                    </p>
                    <p className="text-slate-500">
                      {rr.student_name} ({rr.student_usn}) · +{rr.requested_days} days
                    </p>
                  </div>
                  <StatusBadge status={rr.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-bold text-[#10264A]">
              Waiting List ({data.stats.active_waitlist || 0}) &amp; Suggestions ({data.stats.pending_suggestions || 0})
            </h3>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => navigate('/librarian/waitlist')}
                className="text-xs font-semibold text-[#3978D5]"
              >
                Queue →
              </button>
              <button
                type="button"
                onClick={() => navigate('/librarian/suggestions')}
                className="text-xs font-semibold text-[#3978D5]"
              >
                Suggestions →
              </button>
            </div>
          </div>
          {(data.active_waitlist_entries || []).length === 0 &&
          (data.pending_suggestions || []).length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No active waiting-list entries or pending suggestions.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {(data.active_waitlist_entries || []).slice(0, 3).map((w) => (
                <div key={`wl-${w.id}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">{w.book_title}</p>
                    <p className="text-slate-500">
                      Waitlist #{w.queue_position || '—'} · {w.student_name} ({w.student_usn})
                    </p>
                  </div>
                  <StatusBadge status={w.status} />
                </div>
              ))}
              {(data.pending_suggestions || []).slice(0, 2).map((s) => (
                <div key={`sg-${s.id}`} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#10264A]">Suggestion: {s.title}</p>
                    <p className="text-slate-500">
                      by {s.author} · from {s.student_name}
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function AddBookPage() {
  const toast = useToast();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    author: '',
    isbn: '',
    publisher: '',
    edition: '1st Edition',
    category: 'Computer Science',
    cover_url: '',
    description: '',
    eligible_for_sale: false,
    sale_price: '',
    initial_accession: '',
    shelf_location: 'General Stack A-01',
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const book = await apiFetch('/api/books', {
        method: 'POST',
        body: {
          title: form.title,
          author: form.author,
          isbn: form.isbn,
          publisher: form.publisher,
          edition: form.edition,
          category: form.category,
          cover_url: form.cover_url.trim() || null,
          description: form.description.trim() || null,
          eligible_for_sale: form.eligible_for_sale,
          sale_price:
            form.eligible_for_sale && form.sale_price !== '' ? Number(form.sale_price) : null,
        },
      });
      if (form.initial_accession.trim()) {
        await apiFetch('/api/copies', {
          method: 'POST',
          body: {
            book_id: book.id,
            accession_number: form.initial_accession.trim(),
            shelf_location: form.shelf_location.trim() || 'General Stack A-01',
            eligible_for_sale: form.eligible_for_sale,
            sale_price:
              form.eligible_for_sale && form.sale_price !== '' ? Number(form.sale_price) : null,
          },
        });
      }
      toast.success(`Added "${book.title}" to LIBRIX inventory.`);
      navigate('/librarian/books');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Add New Book Title</h2>
        <p className="text-sm text-slate-500">
          Catalogue a new book title and optionally register its first physical accession copy.
        </p>
      </div>
      <div className="card p-6">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Book Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Author(s) *</label>
              <input
                type="text"
                required
                value={form.author}
                onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">ISBN *</label>
              <input
                type="text"
                required
                value={form.isbn}
                onChange={(e) => setForm((p) => ({ ...p, isbn: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Publisher *</label>
              <input
                type="text"
                required
                value={form.publisher}
                onChange={(e) => setForm((p) => ({ ...p, publisher: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Edition *</label>
              <input
                type="text"
                required
                value={form.edition}
                onChange={(e) => setForm((p) => ({ ...p, edition: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Category *</label>
              <select
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                className="input-field"
              >
                {[
                  'Programming',
                  'Computer Science',
                  'Electronics',
                  'Mathematics',
                  'Engineering',
                  'Physics',
                  'Science',
                  'Fiction',
                  'General Knowledge',
                ].map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Cover Image URL</label>
              <input
                type="url"
                value={form.cover_url}
                onChange={(e) => setForm((p) => ({ ...p, cover_url: e.target.value }))}
                placeholder="https://..."
                className="input-field"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Description</label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                className="input-field"
              />
            </div>
            <div className="flex items-center gap-2">
              <input
                id="add-book-sale"
                type="checkbox"
                checked={form.eligible_for_sale}
                onChange={(e) => setForm((p) => ({ ...p, eligible_for_sale: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-[#3978D5]"
              />
              <label htmlFor="add-book-sale" className="text-sm font-medium text-slate-700">
                Eligible for Student Purchase
              </label>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Sale Price (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                disabled={!form.eligible_for_sale}
                required={form.eligible_for_sale}
                value={form.sale_price}
                onChange={(e) => setForm((p) => ({ ...p, sale_price: e.target.value }))}
                className="input-field"
              />
            </div>
            <div className="border-t border-slate-100 pt-4 sm:col-span-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Optional First Copy Accession #
                </label>
                <input
                  type="text"
                  value={form.initial_accession}
                  onChange={(e) => setForm((p) => ({ ...p, initial_accession: e.target.value }))}
                  placeholder="e.g. 95001"
                  className="input-field font-mono uppercase"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Shelf Location
                </label>
                <input
                  type="text"
                  value={form.shelf_location}
                  onChange={(e) => setForm((p) => ({ ...p, shelf_location: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => navigate('/librarian/books')}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Create Book'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ManageBooks() {
  const toast = useToast();
  const navigate = useNavigate();
  const [books, setBooks] = useState([]);
  const [q, setQ] = useState('');
  const [sortBy, setSortBy] = useState('recent');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ sort: sortBy });
      if (q.trim()) params.set('q', q.trim());
      setBooks(await apiFetch(`/api/books?${params.toString()}`));
      setPage(1);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, sortBy, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const openEdit = (book) => {
    setEditing(book);
    setForm({
      title: book.title,
      author: book.author,
      isbn: book.isbn,
      publisher: book.publisher,
      edition: book.edition,
      category: book.category,
      cover_url: book.cover_url || '',
      description: book.description || '',
      eligible_for_sale: Boolean(book.eligible_for_sale),
      sale_price: book.sale_price ?? '',
    });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch(`/api/books/${editing.id}`, {
        method: 'PUT',
        body: {
          ...form,
          cover_url: form.cover_url.trim() || null,
          description: form.description.trim() || null,
          sale_price:
            form.eligible_for_sale && form.sale_price !== '' ? Number(form.sale_price) : null,
        },
      });
      toast.success(`Updated "${form.title}".`);
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/books/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success(`Deleted "${deleteTarget.title}".`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(books.length / pageSize));
  const paged = books.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Book Inventory</h2>
          <p className="text-sm text-slate-500">Manage all catalogued book titles and sale rules.</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/librarian/add-book')}
          className="btn-primary self-start"
        >
          <BookPlus className="h-4 w-4" />
          Add New Book
        </button>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title, author, ISBN, category, or accession number..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="input-field sm:w-48"
        >
          <option value="recent">Recently Added</option>
          <option value="title_asc">Title A–Z</option>
          <option value="author_asc">Author A–Z</option>
          <option value="available_desc">Most Available</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : books.length === 0 ? (
        <EmptyState icon={BookOpen} title="No books found" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Book Title &amp; Author</th>
                  <th className="px-5 py-3">ISBN / Category</th>
                  <th className="px-5 py-3">Stock</th>
                  <th className="px-5 py-3">Sale Policy</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((b) => (
                  <tr key={b.id} className="hover:bg-[#F6F8FC]/60">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#10264A]">{b.title}</p>
                      <p className="text-xs text-slate-500">
                        {b.author} · {b.publisher} ({b.edition})
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <p className="font-mono text-slate-700">{b.isbn}</p>
                      <p className="text-slate-500">{b.category}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span className="font-semibold text-[#238653]">{b.available_copies} avail</span>
                      {' / '}
                      <span>{b.total_copies} total</span>
                      <p className="text-[11px] text-slate-400">
                        {b.issued_copies} issued · {b.reserved_copies} res · {b.sold_copies} sold
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {b.eligible_for_sale ? (
                        <span className="rounded bg-[#238653]/10 px-2 py-0.5 font-semibold text-[#238653]">
                          {formatCurrency(b.sale_price)}
                        </span>
                      ) : (
                        <span className="text-slate-400">Not for sale</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(b)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-[#10264A]"
                          title="Edit"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(b)}
                          className="rounded-lg p-2 text-slate-500 hover:bg-[#D9534F]/10 hover:text-[#D9534F]"
                          title="Delete"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                Page {page} of {totalPages} ({books.length} books)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title="Edit Book Details">
        {editing && (
          <form onSubmit={handleUpdate} className="space-y-3.5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Title *</label>
              <input
                type="text"
                required
                value={form.title || ''}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                className="input-field"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Author *</label>
                <input
                  type="text"
                  required
                  value={form.author || ''}
                  onChange={(e) => setForm((p) => ({ ...p, author: e.target.value }))}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Category *</label>
                <input
                  type="text"
                  required
                  value={form.category || ''}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  className="input-field"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form.eligible_for_sale)}
                  onChange={(e) => setForm((p) => ({ ...p, eligible_for_sale: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#3978D5]"
                />
                Eligible for Sale
              </label>
              <input
                type="number"
                step="0.01"
                disabled={!form.eligible_for_sale}
                value={form.sale_price ?? ''}
                onChange={(e) => setForm((p) => ({ ...p, sale_price: e.target.value }))}
                placeholder="Sale Price (₹)"
                className="input-field"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        variant="danger"
        title="Delete Book Title"
        confirmLabel="Delete Book"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.title}"? Books with reserved, issued, or sold copies cannot be deleted.`
            : ''
        }
      />
    </div>
  );
}

function ManagePhysicalCopies() {
  const toast = useToast();
  const [copies, setCopies] = useState([]);
  const [books, setBooks] = useState([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    building: 'Main Library',
    floor: '1',
    block: 'A',
    rack: '01',
    shelf: '01',
    condition: 'GOOD',
    condition_notes: '',
  });
  const [historyTarget, setHistoryTarget] = useState(null);
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    book_id: '',
    accession_number: '',
    building: 'Main Library',
    floor: '2',
    block: 'A',
    rack: '04',
    shelf: '03',
    condition: 'GOOD',
    status: 'AVAILABLE',
    eligible_for_sale: false,
    sale_price: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (statusFilter) params.set('status', statusFilter);
      const [cData, bData] = await Promise.all([
        apiFetch(`/api/copies?${params.toString()}`),
        apiFetch('/api/books?limit=200'),
      ]);
      setCopies(cData);
      setBooks(bData);
      setPage(1);
      if (bData.length > 0 && !form.book_id) {
        setForm((p) => ({ ...p, book_id: String(bData[0].id) }));
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, statusFilter, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const handleAddCopy = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/copies', {
        method: 'POST',
        body: {
          book_id: Number(form.book_id),
          accession_number: form.accession_number.trim(),
          building: form.building.trim() || 'Main Library',
          floor: form.floor.trim() || '1',
          block: form.block.trim() || 'A',
          rack: form.rack.trim() || '01',
          shelf: form.shelf.trim() || '01',
          condition: form.condition,
          status: form.status,
          eligible_for_sale: form.eligible_for_sale,
          sale_price:
            form.eligible_for_sale && form.sale_price !== '' ? Number(form.sale_price) : null,
        },
      });
      toast.success(`Physical copy #${form.accession_number.trim().toUpperCase()} added.`);
      setModalOpen(false);
      setForm((p) => ({ ...p, accession_number: '' }));
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleMaintenance = async (copy) => {
    const next = copy.status === 'MAINTENANCE' ? 'AVAILABLE' : 'MAINTENANCE';
    try {
      await apiFetch(`/api/copies/${copy.id}`, {
        method: 'PUT',
        body: {
          status: next,
          condition: next === 'MAINTENANCE' ? 'MAINTENANCE' : 'GOOD',
          condition_notes:
            next === 'MAINTENANCE'
              ? 'Moved to maintenance from desk inventory.'
              : 'Cleared maintenance and restored to available stock.',
        },
      });
      toast.success(`Copy #${copy.accession_number} marked ${next}.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openEditCopy = (copy) => {
    setEditTarget(copy);
    setEditForm({
      building: copy.building || 'Main Library',
      floor: copy.floor || '1',
      block: copy.block || 'A',
      rack: copy.rack || '01',
      shelf: copy.shelf || '01',
      condition: copy.condition || 'GOOD',
      condition_notes: '',
    });
  };

  const handleUpdateCopy = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/copies/${editTarget.id}`, {
        method: 'PUT',
        body: {
          building: editForm.building.trim(),
          floor: editForm.floor.trim(),
          block: editForm.block.trim(),
          rack: editForm.rack.trim(),
          shelf: editForm.shelf.trim(),
          condition: editForm.condition,
          condition_notes: editForm.condition_notes.trim() || undefined,
        },
      });
      toast.success(`Updated shelf location & condition for Copy #${editTarget.accession_number}.`);
      setEditTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const openConditionHistory = async (copy) => {
    setHistoryTarget(copy);
    setHistoryLoading(true);
    try {
      setHistoryRows(await apiFetch(`/api/copies/${copy.id}/condition-history`));
    } catch (err) {
      toast.error(err.message);
      setHistoryRows([]);
    } finally {
      setHistoryLoading(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(copies.length / pageSize));
  const paged = copies.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Physical Copies</h2>
          <p className="text-sm text-slate-500">
            Track unique accession numbers across AVAILABLE, RESERVED, ISSUED, SOLD, and MAINTENANCE.
          </p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="btn-primary self-start">
          <Plus className="h-4 w-4" />
          Add Physical Copy
        </button>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search accession #10285, book title, or shelf..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field sm:w-48"
        >
          <option value="">All Statuses</option>
          <option value="AVAILABLE">AVAILABLE</option>
          <option value="RESERVED">RESERVED</option>
          <option value="ISSUED">ISSUED</option>
          <option value="SOLD">SOLD</option>
          <option value="MAINTENANCE">MAINTENANCE</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : copies.length === 0 ? (
        <EmptyState icon={Layers} title="No physical copies found" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Accession #</th>
                  <th className="px-5 py-3">Book Title</th>
                  <th className="px-5 py-3">Shelf Locator &amp; Condition</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {paged.map((c) => (
                  <tr key={c.id} className="hover:bg-[#F6F8FC]/60">
                    <td className="px-5 py-3 font-mono text-sm font-bold text-[#10264A]">
                      #{c.accession_number}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#10264A]">{c.book_title}</p>
                      <p className="text-xs text-slate-500">{c.book_category}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-[#3978D5]" />
                        <span>{c.shelf_location}</span>
                      </div>
                      <div className="mt-1">
                        <StatusBadge status={c.condition} />
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        {c.status !== 'SOLD' && (
                          <button
                            type="button"
                            onClick={() => openEditCopy(c)}
                            className="btn-secondary py-1 px-2 text-xs"
                            title="Edit Shelf Location & Condition"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Shelf / Cond
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openConditionHistory(c)}
                          className="btn-secondary py-1 px-2 text-xs"
                          title="View Condition History"
                        >
                          <ClipboardList className="h-3.5 w-3.5" />
                          History
                        </button>
                        {(c.status === 'AVAILABLE' || c.status === 'MAINTENANCE') && (
                          <button
                            type="button"
                            onClick={() => toggleMaintenance(c)}
                            className="btn-secondary py-1 px-2 text-xs"
                          >
                            <Wrench className="h-3.5 w-3.5" />
                            {c.status === 'MAINTENANCE' ? 'Restore' : 'Maint'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                Page {page} of {totalPages} ({copies.length} copies)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="btn-secondary py-1 px-2.5 text-xs"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add Physical Book Copy">
        <form onSubmit={handleAddCopy} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Book Title *</label>
            <select
              required
              value={form.book_id}
              onChange={(e) => {
                const chosen = books.find((b) => String(b.id) === e.target.value);
                setForm((p) => ({
                  ...p,
                  book_id: e.target.value,
                  eligible_for_sale: Boolean(chosen?.eligible_for_sale),
                  sale_price: chosen?.sale_price ?? '',
                }));
              }}
              className="input-field"
            >
              {books.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Accession Number *
              </label>
              <input
                type="text"
                required
                value={form.accession_number}
                onChange={(e) => setForm((p) => ({ ...p, accession_number: e.target.value }))}
                placeholder="e.g. 10288"
                className="input-field font-mono uppercase"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Initial Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="input-field"
              >
                <option value="AVAILABLE">AVAILABLE</option>
                <option value="MAINTENANCE">MAINTENANCE</option>
              </select>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-[#F6F8FC] p-3 space-y-2.5">
            <p className="text-xs font-semibold text-[#10264A]">Smart Shelf Locator</p>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              <div className="col-span-2 sm:col-span-2">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Building</label>
                <input
                  type="text"
                  required
                  value={form.building}
                  onChange={(e) => setForm((p) => ({ ...p, building: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Floor</label>
                <input
                  type="text"
                  required
                  value={form.floor}
                  onChange={(e) => setForm((p) => ({ ...p, floor: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Block</label>
                <input
                  type="text"
                  required
                  value={form.block}
                  onChange={(e) => setForm((p) => ({ ...p, block: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Rack</label>
                <input
                  type="text"
                  required
                  value={form.rack}
                  onChange={(e) => setForm((p) => ({ ...p, rack: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Shelf</label>
                <input
                  type="text"
                  required
                  value={form.shelf}
                  onChange={(e) => setForm((p) => ({ ...p, shelf: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                />
              </div>
              <div className="col-span-2 sm:col-span-4">
                <label className="mb-1 block text-[11px] font-medium text-slate-600">Condition</label>
                <select
                  value={form.condition}
                  onChange={(e) => setForm((p) => ({ ...p, condition: e.target.value }))}
                  className="input-field py-1.5 text-xs"
                >
                  <option value="GOOD">GOOD</option>
                  <option value="MINOR_DAMAGE">MINOR DAMAGE</option>
                  <option value="DAMAGED">DAMAGED</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                </select>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Adding...' : 'Add Copy'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Shelf Location & Condition Modal */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `Edit Copy #${editTarget.accession_number}` : 'Edit Copy'}
        subtitle={editTarget?.book_title}
      >
        <form onSubmit={handleUpdateCopy} className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="col-span-2 sm:col-span-3">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Building</label>
              <input
                type="text"
                required
                value={editForm.building}
                onChange={(e) => setEditForm((p) => ({ ...p, building: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Floor</label>
              <input
                type="text"
                required
                value={editForm.floor}
                onChange={(e) => setEditForm((p) => ({ ...p, floor: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Block</label>
              <input
                type="text"
                required
                value={editForm.block}
                onChange={(e) => setEditForm((p) => ({ ...p, block: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Rack</label>
              <input
                type="text"
                required
                value={editForm.rack}
                onChange={(e) => setEditForm((p) => ({ ...p, rack: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Shelf</label>
              <input
                type="text"
                required
                value={editForm.shelf}
                onChange={(e) => setEditForm((p) => ({ ...p, shelf: e.target.value }))}
                className="input-field"
              />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Condition</label>
              <select
                value={editForm.condition}
                onChange={(e) => setEditForm((p) => ({ ...p, condition: e.target.value }))}
                className="input-field"
              >
                <option value="GOOD">GOOD</option>
                <option value="MINOR_DAMAGE">MINOR DAMAGE</option>
                <option value="DAMAGED">DAMAGED</option>
                <option value="MAINTENANCE">MAINTENANCE (locks copy from reservation)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Inspection / Condition Notes
            </label>
            <textarea
              rows={2}
              value={editForm.condition_notes}
              onChange={(e) => setEditForm((p) => ({ ...p, condition_notes: e.target.value }))}
              placeholder="e.g. Spine slightly worn, pages intact"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Condition History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title={historyTarget ? `Condition History — #${historyTarget.accession_number}` : 'Condition History'}
        subtitle={historyTarget?.book_title}
      >
        {historyLoading ? (
          <LoadingState label="Loading condition log..." />
        ) : historyRows.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500">
            No condition changes recorded for this copy yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {historyRows.map((h) => (
              <div key={h.id} className="py-3 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {h.previous_condition && <StatusBadge status={h.previous_condition} />}
                    {h.previous_condition && <span className="text-slate-400">→</span>}
                    <StatusBadge status={h.new_condition} />
                  </div>
                  <span className="text-[11px] text-slate-400">{formatDateTime(h.created_at)}</span>
                </div>
                {h.notes && <p className="text-slate-600">{h.notes}</p>}
                <p className="text-[11px] text-slate-400">Recorded by: {h.recorded_by_name}</p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}

function LibrarianReservations() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [pickupTarget, setPickupTarget] = useState(null);
  const [verifyAccession, setVerifyAccession] = useState('');
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (q.trim()) params.set('q', q.trim());
      setItems(await apiFetch(`/api/reservations?${params.toString()}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, q, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const runSweep = async () => {
    try {
      const res = await apiFetch('/api/reservations/expire-sweep', { method: 'POST' });
      toast.info(`Expiry sweep complete: ${res.released_count} expired reservation(s) released.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const confirmPickup = async () => {
    if (!pickupTarget) return;
    setProcessing(true);
    try {
      const borrow = await apiFetch('/api/borrows/confirm-pickup', {
        method: 'POST',
        body: {
          reservation_id: pickupTarget.id,
          accession_number: verifyAccession.trim() || undefined,
        },
      });
      toast.success(
        `Pickup confirmed! Copy #${borrow.accession_number} issued to ${borrow.student_name}. Due ${formatDate(borrow.due_date)} (14 days).`
      );
      setPickupTarget(null);
      setVerifyAccession('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Reservations</h2>
          <p className="text-sm text-slate-500">
            Verify student reservations and confirm physical handover. The 14-day borrowing period
            begins upon pickup confirmation.
          </p>
        </div>
        <button type="button" onClick={runSweep} className="btn-secondary self-start text-xs">
          <RefreshCw className="h-3.5 w-3.5" />
          Check Expired Holds
        </button>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search Student ID (1KT25EC052), Card ID, student name, accession #, or book..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field sm:w-44"
        >
          <option value="">All Statuses</option>
          <option value="ACTIVE">ACTIVE</option>
          <option value="FULFILLED">FULFILLED</option>
          <option value="EXPIRED">EXPIRED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState icon={Clock} title="No matching reservations" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Reservation ID</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Book &amp; Copy #</th>
                  <th className="px-5 py-3">Expiry</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-[#10264A]">
                      {r.reservation_code}
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#10264A]">{r.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {r.student_usn} · {r.student_card_id}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-[#10264A]">{r.book_title}</p>
                      <p className="font-mono text-xs text-slate-500">
                        Copy #{r.accession_number} · {r.shelf_location}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      {r.status === 'ACTIVE' ? (
                        <CountdownText targetIso={r.expires_at} />
                      ) : (
                        <span className="text-slate-500">{formatDateTime(r.expires_at)}</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {r.status === 'ACTIVE' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPickupTarget(r);
                            setVerifyAccession(r.accession_number);
                          }}
                          className="btn-success py-1.5 text-xs"
                        >
                          Confirm Pickup
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pickupTarget)}
        onClose={() => setPickupTarget(null)}
        onConfirm={confirmPickup}
        loading={processing}
        variant="success"
        title="Verify & Confirm Book Pickup"
        confirmLabel="Confirm Pickup & Issue (14 Days)"
        message={
          pickupTarget
            ? `Confirm physical handover of "${pickupTarget.book_title}" (Copy #${pickupTarget.accession_number}) to ${pickupTarget.student_name} (${pickupTarget.student_usn}). Reservation ${pickupTarget.reservation_code} will be marked FULFILLED and a 14-day return deadline will start now.`
            : ''
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Verify Accession Number on Physical Book
          </label>
          <input
            type="text"
            value={verifyAccession}
            onChange={(e) => setVerifyAccession(e.target.value)}
            className="input-field font-mono uppercase"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

function IssueBooksDesk() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);
  const [searching, setSearching] = useState(false);
  const [availableCopies, setAvailableCopies] = useState([]);
  const [selectedCopyId, setSelectedCopyId] = useState('');
  const [issuing, setIssuing] = useState(false);

  const fetchAvailableCopies = useCallback(async () => {
    try {
      const list = await apiFetch('/api/copies?status=AVAILABLE');
      setAvailableCopies(list);
      if (list.length > 0 && !selectedCopyId) {
        setSelectedCopyId(String(list[0].id));
      }
    } catch {
      // ignore
    }
  }, [selectedCopyId]);

  useEffect(() => {
    fetchAvailableCopies();
  }, [fetchAvailableCopies]);

  const performLookup = async (rawValue) => {
    const val = (rawValue ?? query).trim();
    if (!val) return;
    setSearching(true);
    try {
      const res = await apiFetch(`/api/students/lookup?query=${encodeURIComponent(val)}`);
      setLookupResult(res);
      toast.success(`Verified ${res.student.full_name} (${res.student.usn})`);
    } catch (err) {
      setLookupResult(null);
      toast.error(err.message || 'Student not found.');
    } finally {
      setSearching(false);
    }
  };

  const handleConfirmPickup = async (res) => {
    setIssuing(true);
    try {
      const borrow = await apiFetch('/api/borrows/confirm-pickup', {
        method: 'POST',
        body: { reservation_id: res.id, accession_number: res.accession_number },
      });
      toast.success(
        `Pickup confirmed! Issued copy #${borrow.accession_number} — due ${formatDate(borrow.due_date)}.`
      );
      await performLookup(lookupResult.student.usn);
      await fetchAvailableCopies();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIssuing(false);
    }
  };

  const handleDirectIssue = async (e) => {
    e.preventDefault();
    if (!lookupResult || !selectedCopyId) return;
    setIssuing(true);
    try {
      const borrow = await apiFetch('/api/borrows/direct-issue', {
        method: 'POST',
        body: {
          student_id: lookupResult.student.id,
          book_copy_id: Number(selectedCopyId),
        },
      });
      toast.success(
        `Issued "${borrow.book_title}" (#${borrow.accession_number}) to ${lookupResult.student.full_name}.`
      );
      setSelectedCopyId('');
      await performLookup(lookupResult.student.usn);
      await fetchAvailableCopies();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIssuing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Issue Books &amp; QR Verification Desk</h2>
        <p className="text-sm text-slate-500">
          Search by 10-character Student ID (e.g. 1KT25EC052), Digital Card ID (LIB-2025-0001), or
          scan the student&apos;s Digital Card QR code.
        </p>
      </div>

      <div className="card p-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLookup();
          }}
          className="flex flex-col gap-3 sm:flex-row"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter Student ID (1KT25EC052) or Digital Card ID (LIB-2025-0001)..."
              className="input-field pl-10 font-mono"
            />
          </div>
          <button type="submit" disabled={searching} className="btn-primary">
            {searching ? 'Verifying...' : 'Verify Student'}
          </button>
          <button type="button" onClick={() => setScannerOpen(true)} className="btn-navy">
            <QrCode className="h-4 w-4" />
            Scan QR Code
          </button>
        </form>
      </div>

      {lookupResult && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="card p-6 lg:col-span-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#3978D5]">
                Verified Student
              </span>
              <StatusBadge status={lookupResult.student.is_active ? 'ACTIVE' : 'INACTIVE'} />
            </div>
            <h3 className="mt-2 text-lg font-bold text-[#10264A]">
              {lookupResult.student.full_name}
            </h3>
            <p className="text-xs text-slate-500">{lookupResult.student.department}</p>
            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Student ID</dt>
                <dd className="font-mono font-bold text-[#10264A]">{lookupResult.student.usn}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Digital Card</dt>
                <dd className="font-mono font-semibold text-[#3978D5]">
                  {lookupResult.student.digital_card_id}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Semester</dt>
                <dd className="font-medium text-[#10264A]">Sem {lookupResult.student.semester}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Active Borrows</dt>
                <dd className="font-semibold text-[#10264A]">
                  {lookupResult.active_borrows.length}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-6 lg:col-span-8">
            <div className="card p-6">
              <h3 className="text-sm font-bold text-[#10264A]">
                Active Reservations Ready for Pickup ({lookupResult.active_reservations.length})
              </h3>
              {lookupResult.active_reservations.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">
                  No active reservations awaiting pickup for this student.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {lookupResult.active_reservations.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-[#F6F8FC] p-4 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-[#10264A]">
                            {r.reservation_code}
                          </span>
                          <span className="font-mono text-xs font-semibold text-[#3978D5]">
                            Copy #{r.accession_number}
                          </span>
                          <StatusBadge status={r.status} />
                        </div>
                        <p className="mt-1 text-sm font-semibold text-[#10264A]">{r.book_title}</p>
                        <p className="text-xs text-slate-500">
                          Shelf: {r.shelf_location} · Expires in{' '}
                          <CountdownText targetIso={r.expires_at} />
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={issuing}
                        onClick={() => handleConfirmPickup(r)}
                        className="btn-success shrink-0 text-xs"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Confirm Pickup
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card p-6">
              <h3 className="text-sm font-bold text-[#10264A]">Direct Desk Issue</h3>
              <p className="mt-1 text-xs text-slate-500">
                Issue an available physical copy directly to {lookupResult.student.full_name} for 14
                days.
              </p>
              <form onSubmit={handleDirectIssue} className="mt-4 flex flex-col gap-3 sm:flex-row">
                <select
                  value={selectedCopyId}
                  onChange={(e) => setSelectedCopyId(e.target.value)}
                  className="input-field flex-1"
                  required
                >
                  <option value="">Select an available physical copy...</option>
                  {availableCopies.map((c) => (
                    <option key={c.id} value={c.id}>
                      #{c.accession_number} — {c.book_title} ({c.shelf_location})
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={issuing || !selectedCopyId}
                  className="btn-primary shrink-0"
                >
                  Issue Copy (14 Days)
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      <QRScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDecoded={(decoded) => {
          setQuery(decoded);
          performLookup(decoded);
        }}
      />
    </div>
  );
}

function ReturnBooksDesk() {
  const toast = useToast();
  const [borrows, setBorrows] = useState([]);
  const [q, setQ] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnCondition, setReturnCondition] = useState('GOOD');
  const [returnNotes, setReturnNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ active_only: 'true' });
      if (overdueOnly) params.set('overdue_only', 'true');
      if (q.trim()) params.set('q', q.trim());
      setBorrows(await apiFetch(`/api/borrows?${params.toString()}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, overdueOnly, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const confirmReturn = async () => {
    if (!returnTarget) return;
    setProcessing(true);
    try {
      await apiFetch(`/api/borrows/${returnTarget.id}/return`, {
        method: 'POST',
        body: {
          condition: returnCondition,
          condition_notes: returnNotes.trim() || undefined,
        },
      });
      toast.success(
        `Physical return confirmed for copy #${returnTarget.accession_number} (${
          returnCondition === 'MAINTENANCE' ? 'placed under MAINTENANCE' : 'restored to AVAILABLE'
        }).`
      );
      setReturnTarget(null);
      setReturnCondition('GOOD');
      setReturnNotes('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Return Books &amp; Overdue Desk</h2>
        <p className="text-sm text-slate-500">
          Inspect physical books and confirm returns to restore copies to AVAILABLE.
        </p>
      </div>

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search accession #, Student ID, student name, or book title..."
            className="input-field pl-10"
          />
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-[#F6F8FC] px-3.5 py-2.5 text-sm font-medium text-[#202B3C]">
          <input
            type="checkbox"
            checked={overdueOnly}
            onChange={(e) => setOverdueOnly(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-[#D9534F]"
          />
          Overdue Only
        </label>
      </div>

      {loading ? (
        <LoadingState />
      ) : borrows.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          title={overdueOnly ? 'No overdue books' : 'No active borrowed books'}
        />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Book &amp; Accession #</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Issued / Due</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {borrows.map((b) => (
                  <tr key={b.id} className={b.is_overdue ? 'bg-[#D9534F]/[0.04]' : ''}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#10264A]">{b.book_title}</p>
                      <p className="font-mono text-xs text-slate-500">Copy #{b.accession_number}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-[#10264A]">{b.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {b.student_usn} · {b.student_card_id}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <p className="text-slate-600">Issued: {formatDate(b.issued_at)}</p>
                      <p className={b.is_overdue ? 'font-semibold text-[#D9534F]' : 'text-slate-500'}>
                        Due: {formatDate(b.due_date)}
                      </p>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={b.display_status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => setReturnTarget(b)}
                        className="btn-primary py-1.5 text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Confirm Return
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(returnTarget)}
        onClose={() => {
          setReturnTarget(null);
          setReturnCondition('GOOD');
          setReturnNotes('');
        }}
        onConfirm={confirmReturn}
        loading={processing}
        variant="success"
        title="Inspect & Confirm Physical Book Return"
        confirmLabel="Confirm Return"
        message={
          returnTarget
            ? `Confirm physical return of "${returnTarget.book_title}" (Copy #${returnTarget.accession_number}) from ${returnTarget.student_name} (${returnTarget.student_usn}).`
            : ''
        }
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Inspected Copy Condition
            </label>
            <select
              value={returnCondition}
              onChange={(e) => setReturnCondition(e.target.value)}
              className="input-field"
            >
              <option value="GOOD">GOOD (Return to Available / Offer to Waitlist)</option>
              <option value="MINOR_DAMAGE">MINOR DAMAGE (Return to Available)</option>
              <option value="DAMAGED">DAMAGED (Return to Available, Logged)</option>
              <option value="MAINTENANCE">MAINTENANCE (Hold from circulation for repair)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Inspection Notes (optional)
            </label>
            <input
              type="text"
              value={returnNotes}
              onChange={(e) => setReturnNotes(e.target.value)}
              placeholder="e.g. Clean condition, no missing pages"
              className="input-field"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

function LibrarianPurchaseRequests() {
  const toast = useToast();
  const [requests, setRequests] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [approveMode, setApproveMode] = useState(true);
  const [paymentRef, setPaymentRef] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      setRequests(await apiFetch(`/api/purchases/requests${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReview = async () => {
    if (!reviewTarget) return;
    if (approveMode && !paymentRef.trim()) {
      toast.error('Please enter a manual payment receipt reference.');
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/purchases/requests/${reviewTarget.id}/review`, {
        method: 'POST',
        body: {
          approve: approveMode,
          payment_reference: approveMode ? paymentRef.trim() : undefined,
          librarian_note: note.trim() || undefined,
        },
      });
      toast.success(
        approveMode
          ? `Sale confirmed for copy #${reviewTarget.accession_number}. Copy is now SOLD.`
          : `Purchase request #${reviewTarget.id} declined.`
      );
      setReviewTarget(null);
      setPaymentRef('');
      setNote('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Purchase Requests</h2>
          <p className="text-sm text-slate-500">
            Manually confirm desk payment before completing a permanent copy sale.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field w-44"
        >
          <option value="">All Requests</option>
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : requests.length === 0 ? (
        <EmptyState icon={ShoppingBag} title="No purchase requests" />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {requests.map((pr) => (
            <div key={pr.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#10264A]">
                      Copy #{pr.accession_number}
                    </span>
                    <StatusBadge status={pr.status} />
                  </div>
                  <h3 className="mt-1.5 text-base font-semibold text-[#10264A]">{pr.book_title}</h3>
                  <p className="text-xs text-slate-500">
                    {pr.student_name} ({pr.student_usn} · {pr.student_card_id})
                  </p>
                </div>
                <p className="text-base font-bold text-[#238653]">
                  {formatCurrency(pr.requested_price)}
                </p>
              </div>
              {pr.student_note && (
                <p className="mt-3 rounded-lg bg-[#F6F8FC] p-2.5 text-xs text-slate-600">
                  Student note: &ldquo;{pr.student_note}&rdquo;
                </p>
              )}
              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-400">{formatDateTime(pr.created_at)}</span>
                {pr.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(pr);
                        setApproveMode(false);
                      }}
                      className="btn-secondary py-1.5 text-xs text-[#D9534F]"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Decline
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(pr);
                        setApproveMode(true);
                      }}
                      className="btn-success py-1.5 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirm Payment &amp; Sale
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(reviewTarget)}
        onClose={() => {
          setReviewTarget(null);
          setPaymentRef('');
          setNote('');
        }}
        onConfirm={handleReview}
        loading={submitting}
        variant={approveMode ? 'success' : 'danger'}
        title={approveMode ? 'Confirm Manual Payment & Sale' : 'Decline Purchase Request'}
        confirmLabel={approveMode ? 'Complete Sale' : 'Decline Request'}
        message={
          reviewTarget
            ? approveMode
              ? `Confirm manual receipt of ${formatCurrency(reviewTarget.requested_price)} from ${reviewTarget.student_name} for copy #${reviewTarget.accession_number}? Copy will permanently change to SOLD.`
              : `Decline purchase request from ${reviewTarget.student_name}? The book remains on active loan.`
            : ''
        }
      >
        <div className="space-y-3">
          {approveMode && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Manual Payment Receipt Reference *
              </label>
              <input
                type="text"
                required
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
                placeholder="e.g. DEMO-PAY-2026-0192"
                className="input-field font-mono"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Librarian Note</label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional verification note"
              className="input-field"
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}

function StudentsDirectory() {
  const toast = useToast();
  const [students, setStudents] = useState([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
      setStudents(await apiFetch(`/api/students${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [q, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Students</h2>
        <p className="text-sm text-slate-500">
          Search students by Student ID, Digital Card ID, name, or department.
        </p>
      </div>
      <div className="card p-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search 1KT25EC052, LIB-2025-0001, student name..."
            className="input-field pl-10"
          />
        </div>
      </div>
      {loading ? (
        <LoadingState />
      ) : students.length === 0 ? (
        <EmptyState icon={Users} title="No students found" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Student ID / Digital Card</th>
                  <th className="px-5 py-3">Department</th>
                  <th className="px-5 py-3">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((st) => (
                  <tr key={st.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#10264A]">{st.full_name}</p>
                      <p className="text-xs text-slate-500">{st.email}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs">
                      <p className="font-bold text-[#10264A]">{st.usn}</p>
                      <p className="text-[#3978D5]">{st.digital_card_id}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {st.department} · Sem {st.semester}
                    </td>
                    <td className="px-5 py-3.5 text-xs">
                      <span className="font-medium text-[#10264A]">{st.active_borrows} borrowed</span>
                      {' · '}
                      <span className="text-[#9E6A12]">{st.active_reservations} reserved</span>
                      {st.overdue_borrows > 0 && (
                        <span className="ml-2 rounded bg-[#D9534F]/10 px-1.5 py-0.5 font-semibold text-[#D9534F]">
                          {st.overdue_borrows} overdue
                        </span>
                      )}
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

function LibrarianTransactions() {
  const toast = useToast();
  const [events, setEvents] = useState([]);
  const [eventType, setEventType] = useState('ALL');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ event_type: eventType });
      if (q.trim()) params.set('q', q.trim());
      setEvents(await apiFetch(`/api/borrows/transactions?${params.toString()}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [eventType, q, toast]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Transactions</h2>
        <p className="text-sm text-slate-500">
          Permanent transaction history linked to physical accession numbers.
        </p>
      </div>
      <div className="card flex flex-col gap-3 p-4 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search book, accession #, student name, or card ID..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="input-field sm:w-44"
        >
          <option value="ALL">All Types</option>
          <option value="RESERVATION">Reservations</option>
          <option value="ISSUED">Issues</option>
          <option value="RETURNED">Returns</option>
          <option value="SALE">Sales</option>
        </select>
      </div>
      {loading ? (
        <LoadingState />
      ) : events.length === 0 ? (
        <EmptyState icon={History} title="No transactions found" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Book &amp; Copy #</th>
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
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#10264A]">{ev.student_name}</p>
                      <p className="font-mono text-slate-500">{ev.student_card_id}</p>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#10264A]">{ev.book_title}</p>
                      <p className="font-mono text-slate-500">#{ev.accession_number}</p>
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

function LibrarianReports() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/dashboard/librarian/reports')
      .then(setData)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  const exportCsv = () => {
    if (!data) return;
    const rows = [
      ['Metric', 'Value'],
      ['Total Students', data.summary.total_students],
      ['Total Book Titles', data.summary.total_books],
      ['Total Physical Copies', data.summary.total_copies],
      ['All-Time Borrows', data.summary.total_borrows_all_time],
      ['All-Time Reservations', data.summary.total_reservations_all_time],
      ['Total Sales Count', data.summary.total_sales],
      ['Total Sales Revenue (INR)', data.summary.total_sales_revenue],
    ];
    const csv = rows.map((r) => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `LIBRIX-Operational-Report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) return <LoadingState label="Generating real-time library reports..." />;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Operational Reports</h2>
          <p className="text-sm text-slate-500">
            Database-driven inventory, reservation, and circulation metrics.
          </p>
        </div>
        <button type="button" onClick={exportCsv} className="btn-primary self-start text-xs">
          <Download className="h-4 w-4" />
          Export CSV Summary
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="All-Time Borrows" value={data.summary.total_borrows_all_time} icon={BookCheck} accent="royal" />
        <StatCard label="All-Time Reservations" value={data.summary.total_reservations_all_time} icon={Clock} accent="amber" />
        <StatCard label="Confirmed Sales" value={data.summary.total_sales} icon={ShoppingBag} accent="navy" />
        <StatCard
          label="Sales Revenue"
          value={formatCurrency(data.summary.total_sales_revenue)}
          icon={BarChart3}
          accent="emerald"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="text-sm font-bold text-[#10264A]">Inventory Distribution</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.inventory_status}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Copies" radius={[6, 6, 0, 0]}>
                  {data.charts.inventory_status.map((entry, idx) => (
                    <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-[#10264A]">Reservation Outcomes</h3>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.charts.reservation_statistics}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="count" name="Reservations" fill="#3978D5" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {(data.charts.most_requested_books || []).length > 0 && (
          <div className="card p-5 lg:col-span-2">
            <h3 className="text-sm font-bold text-[#10264A]">
              Most Requested Books (Reservations &amp; Waiting List Demand)
            </h3>
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.most_requested_books} layout="vertical" margin={{ left: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="title" width={180} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="requests" name="Total Requests" fill="#10264A" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function LibrarianWaitingList() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      setItems(await apiFetch(`/api/waitlist${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const sweepOffers = async () => {
    try {
      const res = await apiFetch('/api/waitlist/expire-sweep', { method: 'POST' });
      toast.info(`Offer sweep complete: ${res.expired_offers} expired offer(s) processed.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const cancelEntry = async (entry) => {
    try {
      await apiFetch(`/api/waitlist/${entry.id}/cancel`, { method: 'POST' });
      toast.success(`Cancelled waiting-list entry for ${entry.student_name}.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Smart Waiting List Queue</h2>
          <p className="text-sm text-slate-500">
            Fair FIFO queues automatically notify the next student when a physical copy returns.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="input-field w-40"
          >
            <option value="">All Statuses</option>
            <option value="WAITING">WAITING</option>
            <option value="OFFERED">OFFERED</option>
            <option value="FULFILLED">FULFILLED</option>
            <option value="EXPIRED">EXPIRED</option>
            <option value="CANCELLED">CANCELLED</option>
          </select>
          <button type="button" onClick={sweepOffers} className="btn-secondary text-xs">
            <RefreshCw className="h-3.5 w-3.5" />
            Check Expired Offers
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState icon={ListOrdered} title="No waiting-list entries found" />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Queue #</th>
                  <th className="px-5 py-3">Book</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Offer / Window</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((w) => (
                  <tr key={w.id}>
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#10264A]">
                      {w.queue_position ? `#${w.queue_position}` : '—'}
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#10264A]">{w.book_title}</p>
                      <p className="text-xs text-slate-500">{w.book_author}</p>
                    </td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#10264A]">{w.student_name}</p>
                      <p className="font-mono text-xs text-slate-500">{w.student_usn}</p>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {w.status === 'OFFERED' && w.offer_expires_at ? (
                        <div>
                          <span className="font-mono font-semibold text-[#238653]">
                            Copy #{w.offered_accession_number}
                          </span>
                          <div>
                            <CountdownText targetIso={w.offer_expires_at} />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Joined {formatDateTime(w.created_at)}</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={w.status} />
                    </td>
                    <td className="px-5 py-3 text-right">
                      {w.status === 'WAITING' || w.status === 'OFFERED' ? (
                        <button
                          type="button"
                          onClick={() => cancelEntry(w)}
                          className="btn-secondary py-1 text-xs text-[#D9534F]"
                        >
                          Remove
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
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

function LibrarianRenewalRequests() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [approveMode, setApproveMode] = useState(true);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      setItems(await apiFetch(`/api/renewals${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReview = async () => {
    if (!reviewTarget) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/renewals/${reviewTarget.id}/review`, {
        method: 'POST',
        body: {
          approve: approveMode,
          librarian_note: note.trim() || undefined,
        },
      });
      toast.success(
        approveMode
          ? `Renewal approved (+${reviewTarget.requested_days} days) for ${reviewTarget.student_name}.`
          : `Renewal request declined.`
      );
      setReviewTarget(null);
      setNote('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Book Renewal Requests</h2>
          <p className="text-sm text-slate-500">
            Approve or decline student loan extensions. Renewals automatically respect waiting-list
            priority.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field w-44"
        >
          <option value="PENDING">Pending Only</option>
          <option value="">All Requests</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState icon={RefreshCw} title="No renewal requests found" />
      ) : (
        <div className="space-y-4">
          {items.map((r) => (
            <div key={r.id} className="card p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-[#3978D5]">
                      Copy #{r.accession_number}
                    </span>
                    <StatusBadge status={r.status} />
                    <span className="rounded bg-[#EAF2FF] px-2 py-0.5 text-xs font-semibold text-[#10264A]">
                      +{r.requested_days} days
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[#10264A]">{r.book_title}</h3>
                  <p className="text-xs text-slate-600">
                    {r.student_name} ({r.student_usn}) · Current Due: {formatDate(r.previous_due_date)}
                    {r.new_due_date ? ` → New Due: ${formatDate(r.new_due_date)}` : ''}
                  </p>
                  {r.reason && <p className="text-xs text-slate-500">Student reason: {r.reason}</p>}
                  {r.librarian_note && (
                    <p className="text-xs text-slate-500">Librarian note: {r.librarian_note}</p>
                  )}
                </div>
                {r.status === 'PENDING' && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(r);
                        setApproveMode(true);
                        setNote('');
                      }}
                      className="btn-success py-1.5 text-xs"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReviewTarget(r);
                        setApproveMode(false);
                        setNote('');
                      }}
                      className="btn-danger py-1.5 text-xs"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        onConfirm={handleReview}
        loading={submitting}
        variant={approveMode ? 'success' : 'danger'}
        title={approveMode ? 'Approve Book Renewal' : 'Reject Book Renewal'}
        confirmLabel={approveMode ? 'Approve Extension' : 'Decline Request'}
        message={
          reviewTarget
            ? approveMode
              ? `Extend "${reviewTarget.book_title}" (Copy #${reviewTarget.accession_number}) for ${reviewTarget.student_name} by ${reviewTarget.requested_days} days?`
              : `Decline renewal request for "${reviewTarget.book_title}" from ${reviewTarget.student_name}?`
            : ''
        }
      >
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Librarian Note (optional)
          </label>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={approveMode ? 'e.g. Approved for 7 additional days' : 'e.g. High exam demand'}
            className="input-field"
          />
        </div>
      </ConfirmDialog>
    </div>
  );
}

function LibrarianBookSuggestions() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [nextStatus, setNextStatus] = useState('APPROVED');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = statusFilter ? `?status=${statusFilter}` : '';
      setItems(await apiFetch(`/api/suggestions${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const submitReview = async (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSaving(true);
    try {
      await apiFetch(`/api/suggestions/${reviewTarget.id}/review`, {
        method: 'POST',
        body: { status: nextStatus, librarian_note: note.trim() || undefined },
      });
      toast.success(`Suggestion "${reviewTarget.title}" marked ${nextStatus.replace(/_/g, ' ')}.`);
      setReviewTarget(null);
      setNote('');
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Student Book Suggestions</h2>
          <p className="text-sm text-slate-500">
            Review acquisition requests submitted by students and track titles added to inventory.
          </p>
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field w-52"
        >
          <option value="">All Suggestions</option>
          <option value="PENDING">PENDING</option>
          <option value="APPROVED">APPROVED</option>
          <option value="ADDED_TO_INVENTORY">ADDED TO INVENTORY</option>
          <option value="REJECTED">REJECTED</option>
        </select>
      </div>

      {loading ? (
        <LoadingState />
      ) : items.length === 0 ? (
        <EmptyState icon={Lightbulb} title="No book suggestions found" />
      ) : (
        <div className="space-y-4">
          {items.map((s) => (
            <div key={s.id} className="card p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-[#10264A]">{s.title}</h3>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-xs text-slate-600">
                    by {s.author} {s.isbn ? `· ISBN ${s.isbn}` : ''}
                  </p>
                  <p className="text-xs text-slate-500">
                    Suggested by {s.student_name} ({s.student_usn}) on {formatDateTime(s.created_at)}
                  </p>
                  <p className="mt-1 text-sm text-slate-700">{s.reason}</p>
                  {s.librarian_note && (
                    <p className="rounded-lg bg-[#F6F8FC] px-3 py-1.5 text-xs text-slate-600">
                      <strong>Desk Note:</strong> {s.librarian_note}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setReviewTarget(s);
                    setNextStatus(s.status === 'PENDING' ? 'APPROVED' : s.status);
                    setNote(s.librarian_note || '');
                  }}
                  className="btn-secondary shrink-0 py-1.5 text-xs"
                >
                  Update Status
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title="Review Book Suggestion"
        subtitle={reviewTarget?.title}
      >
        <form onSubmit={submitReview} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Decision Status</label>
            <select
              value={nextStatus}
              onChange={(e) => setNextStatus(e.target.value)}
              className="input-field"
            >
              <option value="APPROVED">APPROVED (For Purchase)</option>
              <option value="ADDED_TO_INVENTORY">ADDED TO INVENTORY</option>
              <option value="REJECTED">REJECTED</option>
              <option value="PENDING">PENDING</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Note for Student (optional)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Ordered 3 copies for next month's intake"
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReviewTarget(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : 'Save Decision'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function LibrarianNotifications({ onReadChange }) {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/notifications')
      .then(setItems)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  const markAllRead = async () => {
    await apiFetch('/api/notifications/read-all', { method: 'POST' });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    toast.success('All desk notifications marked read.');
    if (onReadChange) onReadChange();
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Librarian Notification Centre</h2>
          <p className="text-sm text-slate-500">
            New reservations, upcoming expiries, overdue books, and purchase requests.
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
        <EmptyState icon={Bell} title="No alerts right now" />
      ) : (
        <div className="card divide-y divide-slate-100">
          {items.map((n) => (
            <div key={n.id} className={`p-4 ${n.is_read ? 'bg-white' : 'bg-[#EAF2FF]/45'}`}>
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[#10264A]">{n.title}</h4>
                <span className="text-xs text-slate-400">{formatDateTime(n.created_at)}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{n.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function LibrarianPortal() {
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
    { to: '/librarian', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/librarian/books', label: 'Book Inventory', icon: BookOpen },
    { to: '/librarian/add-book', label: 'Add Book', icon: BookPlus },
    { to: '/librarian/copies', label: 'Physical Copies', icon: Hash },
    { to: '/librarian/reservations', label: 'Reservations', icon: Clock },
    { to: '/librarian/waitlist', label: 'Waiting List', icon: ListOrdered },
    { to: '/librarian/issue', label: 'Issue Books', icon: QrCode },
    { to: '/librarian/return', label: 'Return Books', icon: RotateCcw },
    { to: '/librarian/renewals', label: 'Renewal Requests', icon: RefreshCw },
    { to: '/librarian/purchases', label: 'Purchase Requests', icon: ShoppingBag },
    { to: '/librarian/suggestions', label: 'Book Suggestions', icon: Lightbulb },
    { to: '/librarian/students', label: 'Students', icon: Users },
    { to: '/librarian/transactions', label: 'Transactions', icon: History },
    { to: '/librarian/reports', label: 'Reports', icon: BarChart3 },
    { to: '/librarian/notifications', label: 'Notifications', icon: Bell, badge: unreadCount },
  ];

  return (
    <DashboardLayout title="Librarian Desk" roleBadge="Librarian Staff" navItems={navItems}>
      <Routes>
        <Route index element={<LibrarianOverview />} />
        <Route path="books" element={<ManageBooks />} />
        <Route path="add-book" element={<AddBookPage />} />
        <Route path="copies" element={<ManagePhysicalCopies />} />
        <Route path="reservations" element={<LibrarianReservations />} />
        <Route path="waitlist" element={<LibrarianWaitingList />} />
        <Route path="issue" element={<IssueBooksDesk />} />
        <Route path="return" element={<ReturnBooksDesk />} />
        <Route path="renewals" element={<LibrarianRenewalRequests />} />
        <Route path="purchases" element={<LibrarianPurchaseRequests />} />
        <Route path="suggestions" element={<LibrarianBookSuggestions />} />
        <Route path="students" element={<StudentsDirectory />} />
        <Route path="transactions" element={<LibrarianTransactions />} />
        <Route path="reports" element={<LibrarianReports />} />
        <Route
          path="notifications"
          element={<LibrarianNotifications onReadChange={refreshUnread} />}
        />
      </Routes>
    </DashboardLayout>
  );
}
