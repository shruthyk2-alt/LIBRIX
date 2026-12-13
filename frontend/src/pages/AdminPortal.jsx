import React, { useCallback, useEffect, useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  Clock,
  Database,
  Download,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Save,
  Settings,
  Shield,
  ShoppingBag,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch, downloadFile } from '../lib/api';
import { formatCurrency, formatDate, formatDateTime } from '../lib/format';
import { useToast } from '../context/ToastContext';
import { DashboardLayout } from '../components/DashboardLayout';
import { EmptyState, LoadingState, Modal, StatCard, StatusBadge } from '../components/UI';

const CHART_COLORS = ['#3978D5', '#10264A', '#238653', '#D99A32', '#64748B', '#D9534F'];

function AdminOverview() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/dashboard/admin')
      .then(setData)
      .catch((err) => toast.error(err.message || 'Failed to load admin analytics.'))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <LoadingState label="Computing real-time library analytics..." />;
  if (!data) return null;

  const s = data.stats;
  const c = data.charts;

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard label="Total Students" value={s.total_students} icon={GraduationCap} accent="royal" />
        <StatCard label="Total Librarians" value={s.total_librarians} icon={Shield} accent="navy" />
        <StatCard label="Total Books" value={s.total_books} icon={BookOpen} accent="royal" />
        <StatCard label="Physical Copies" value={s.total_physical_copies} icon={Layers} accent="navy" />
        <StatCard
          label="Available Stock"
          value={s.available_inventory}
          icon={BookMarked}
          accent="emerald"
        />
        <StatCard
          label="Active Borrows"
          value={s.active_borrowing_records}
          icon={BookMarked}
          accent="royal"
        />
        <StatCard label="Active Holds" value={s.active_reservations} icon={Clock} accent="amber" />
        <StatCard label="Overdue Books" value={s.overdue_records} icon={AlertTriangle} accent="rose" />
        <StatCard label="Books Sold" value={s.total_sales} icon={ShoppingBag} accent="navy" />
        <StatCard
          label="Sales Revenue"
          value={formatCurrency(s.total_sales_revenue)}
          icon={ShoppingBag}
          accent="emerald"
        />
      </div>

      {/* Charts Row 1: Monthly Borrowing Activity & Inventory Distribution */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card p-6 lg:col-span-7">
          <h3 className="text-sm font-bold text-[#10264A]">Monthly Borrowing Activity</h3>
          <p className="text-xs text-slate-500">Live circulation volume across the last 6 months</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={c.monthly_borrowing_trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Area
                  type="monotone"
                  dataKey="borrows"
                  name="Books Issued"
                  stroke="#3978D5"
                  fill="#EAF2FF"
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="returns"
                  name="Books Returned"
                  stroke="#238653"
                  fill="#23865322"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6 lg:col-span-5">
          <h3 className="text-sm font-bold text-[#10264A]">Inventory Distribution</h3>
          <p className="text-xs text-slate-500">Current physical copy states</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.inventory_status}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Physical Copies" radius={[6, 6, 0, 0]}>
                  {c.inventory_status.map((entry, idx) => (
                    <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Most Borrowed Books & Popular Categories */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card p-6 lg:col-span-6">
          <h3 className="text-sm font-bold text-[#10264A]">Most Borrowed Books</h3>
          <p className="text-xs text-slate-500">Top titles by actual circulation records</p>
          <div className="mt-4 h-72 w-full">
            {c.popular_books.length === 0 ? (
              <p className="py-12 text-center text-xs text-slate-500">No borrowing data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={c.popular_books} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                  <YAxis dataKey="title" type="category" width={145} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="borrows" name="Total Borrows" fill="#10264A" radius={[0, 6, 6, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card p-6 lg:col-span-6">
          <h3 className="text-sm font-bold text-[#10264A]">Popular Categories</h3>
          <p className="text-xs text-slate-500">Physical copies across academic subjects</p>
          <div className="mt-4 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={c.category_distribution}
                  dataKey="copies"
                  nameKey="category"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={95}
                  paddingAngle={2}
                >
                  {c.category_distribution.map((entry, idx) => (
                    <Cell key={entry.category} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 3: Reservation Statistics & Monthly Sales */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="card p-6 lg:col-span-5">
          <h3 className="text-sm font-bold text-[#10264A]">Reservation Statistics</h3>
          <p className="text-xs text-slate-500">Active, Fulfilled, Expired, and Cancelled holds</p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.reservation_statistics}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="status" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Reservations" radius={[6, 6, 0, 0]}>
                  {c.reservation_statistics.map((entry, idx) => (
                    <Cell key={entry.status} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-6 lg:col-span-7">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h3 className="text-sm font-bold text-[#10264A]">Monthly Sales</h3>
              <p className="text-xs text-slate-500">Confirmed permanent book sales &amp; revenue</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded bg-[#D99A32]/15 px-2.5 py-1 font-semibold text-[#9E6A12]">
                Pending: {c.purchase_statistics.pending_requests}
              </span>
              <span className="rounded bg-[#238653]/10 px-2.5 py-1 font-semibold text-[#238653]">
                Sales: {c.purchase_statistics.approved_sales}
              </span>
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={c.purchase_statistics.monthly_sales}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="revenue" name="Sales Revenue (₹)" fill="#238653" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminRecordsView() {
  const toast = useToast();
  const [tab, setTab] = useState('borrows');
  const [borrows, setBorrows] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [sales, setSales] = useState([]);
  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch('/api/borrows'),
      apiFetch('/api/reservations'),
      apiFetch('/api/purchases/sales'),
      apiFetch('/api/books?limit=200'),
    ])
      .then(([b, r, s, bk]) => {
        setBorrows(b);
        setReservations(r);
        setSales(s);
        setBooks(bk);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <LoadingState label="Loading system-wide records..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Inventory, Circulation &amp; Sales</h2>
          <p className="text-sm text-slate-500">
            System-wide view of all books, reservations, borrowing records, and confirmed sales.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            ['borrows', `Borrows (${borrows.length})`],
            ['reservations', `Reservations (${reservations.length})`],
            ['sales', `Sales (${sales.length})`],
            ['books', `Books (${books.length})`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={tab === key ? 'btn-primary py-1.5 text-xs' : 'btn-secondary py-1.5 text-xs'}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          {tab === 'borrows' && (
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Book &amp; Copy #</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Issued</th>
                  <th className="px-5 py-3">Due</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {borrows.map((b) => (
                  <tr key={b.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#10264A]">{b.book_title}</p>
                      <p className="font-mono text-xs text-slate-500">#{b.accession_number}</p>
                    </td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#10264A]">{b.student_name}</p>
                      <p className="font-mono text-slate-500">{b.student_usn}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(b.issued_at)}</td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDate(b.due_date)}</td>
                    <td className="px-5 py-3">
                      <StatusBadge status={b.display_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'reservations' && (
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Code</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Book &amp; Copy #</th>
                  <th className="px-5 py-3">Reserved</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reservations.map((r) => (
                  <tr key={r.id}>
                    <td className="px-5 py-3 font-mono text-xs font-bold text-[#10264A]">
                      {r.reservation_code}
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {r.student_name} ({r.student_usn})
                    </td>
                    <td className="px-5 py-3 text-xs">
                      {r.book_title} · #{r.accession_number}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">
                      {formatDateTime(r.reserved_at)}
                    </td>
                    <td className="px-5 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'sales' && (
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Sold At</th>
                  <th className="px-5 py-3">Book &amp; Copy #</th>
                  <th className="px-5 py-3">Student</th>
                  <th className="px-5 py-3">Receipt Ref</th>
                  <th className="px-5 py-3 text-right">Price</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateTime(s.sold_at)}</td>
                    <td className="px-5 py-3 text-xs">
                      <p className="font-medium text-[#10264A]">{s.book_title}</p>
                      <p className="font-mono text-slate-500">#{s.accession_number}</p>
                    </td>
                    <td className="px-5 py-3 text-xs">{s.student_name}</td>
                    <td className="px-5 py-3 font-mono text-xs text-[#3978D5]">
                      {s.payment_reference}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-[#238653]">
                      {formatCurrency(s.sale_price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {tab === 'books' && (
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Title &amp; Author</th>
                  <th className="px-5 py-3">Category</th>
                  <th className="px-5 py-3">Total Copies</th>
                  <th className="px-5 py-3">Available</th>
                  <th className="px-5 py-3">Sold</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {books.map((b) => (
                  <tr key={b.id}>
                    <td className="px-5 py-3">
                      <p className="font-medium text-[#10264A]">{b.title}</p>
                      <p className="text-xs text-slate-500">{b.author}</p>
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-600">{b.category}</td>
                    <td className="px-5 py-3 text-xs font-semibold">{b.total_copies}</td>
                    <td className="px-5 py-3 text-xs font-semibold text-[#238653]">
                      {b.available_copies}
                    </td>
                    <td className="px-5 py-3 text-xs font-semibold text-[#10264A]">
                      {b.sold_copies}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function AdminUserManagement() {
  const toast = useToast();
  const [users, setUsers] = useState([]);
  const [roleFilter, setRoleFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [staffForm, setStaffForm] = useState({
    full_name: '',
    username: '',
    email: '',
    phone: '',
    password: '',
    role: 'LIBRARIAN',
    employee_id: '',
    desk_section: 'Main Circulation Desk',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = roleFilter ? `?role=${roleFilter}` : '';
      setUsers(await apiFetch(`/api/admin/users${qs}`));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/staff', {
        method: 'POST',
        body: {
          ...staffForm,
          username: staffForm.username.trim() || undefined,
          employee_id: staffForm.employee_id.trim() || undefined,
        },
      });
      toast.success(`${staffForm.role} account created for ${staffForm.full_name}.`);
      setModalOpen(false);
      setStaffForm({
        full_name: '',
        username: '',
        email: '',
        phone: '',
        password: '',
        role: 'LIBRARIAN',
        employee_id: '',
        desk_section: 'Main Circulation Desk',
      });
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u) => {
    try {
      await apiFetch(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: { is_active: !u.is_active },
      });
      toast.success(`${u.full_name} is now ${!u.is_active ? 'active' : 'deactivated'}.`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Users &amp; Permissions</h2>
          <p className="text-sm text-slate-500">
            Manage students, onboard Librarian or Administrator accounts, and control access.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="input-field w-40"
          >
            <option value="">All Roles</option>
            <option value="STUDENT">Students</option>
            <option value="LIBRARIAN">Librarians</option>
            <option value="ADMIN">Administrators</option>
          </select>
          <button type="button" onClick={() => setModalOpen(true)} className="btn-primary">
            <UserPlus className="h-4 w-4" />
            Add Staff Account
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-sm">
              <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Login ID / Username</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#10264A]">{u.full_name}</p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-[#3978D5]">
                      {u.username}
                      {u.student_profile && (
                        <span className="ml-2 text-slate-400">
                          ({u.student_profile.digital_card_id})
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={u.role} />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={u.is_active ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => toggleActive(u)}
                        className="btn-secondary py-1.5 text-xs"
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create Librarian / Administrator Account"
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name *</label>
              <input
                type="text"
                required
                value={staffForm.full_name}
                onChange={(e) => setStaffForm((p) => ({ ...p, full_name: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Username *</label>
              <input
                type="text"
                required
                value={staffForm.username}
                onChange={(e) => setStaffForm((p) => ({ ...p, username: e.target.value }))}
                placeholder="e.g. librarian2"
                className="input-field font-mono"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Role *</label>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm((p) => ({ ...p, role: e.target.value }))}
                className="input-field"
              >
                <option value="LIBRARIAN">LIBRARIAN</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Email *</label>
              <input
                type="email"
                required
                value={staffForm.email}
                onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Password (min 8 chars) *
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={staffForm.password}
                onChange={(e) => setStaffForm((p) => ({ ...p, password: e.target.value }))}
                className="input-field"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function AdminSystemSettings() {
  const toast = useToast();
  const [settings, setSettings] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const list = await apiFetch('/api/admin/settings');
      setSettings(list);
      const map = {};
      list.forEach((s) => {
        map[s.key] = s.value;
      });
      setDrafts(map);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const saveSetting = async (key) => {
    setSavingKey(key);
    try {
      await apiFetch(`/api/admin/settings/${key}`, {
        method: 'PUT',
        body: { value: String(drafts[key] ?? '') },
      });
      toast.success(`Updated setting "${key}".`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSavingKey(null);
    }
  };

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">System Settings</h2>
        <p className="text-sm text-slate-500">
          Configure LIBRIX reservation duration, loan periods, and circulation limits.
        </p>
      </div>
      <div className="card divide-y divide-slate-100">
        {settings.map((s) => (
          <div
            key={s.key}
            className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
          >
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#3978D5]">
                {s.key}
              </p>
              <p className="mt-0.5 text-sm text-slate-600">{s.description}</p>
            </div>
            <div className="flex items-center gap-2 sm:w-80">
              <input
                type="text"
                value={drafts[s.key] ?? ''}
                onChange={(e) => setDrafts((p) => ({ ...p, [s.key]: e.target.value }))}
                className="input-field"
              />
              <button
                type="button"
                disabled={savingKey === s.key}
                onClick={() => saveSetting(s.key)}
                className="btn-primary shrink-0"
              >
                <Save className="h-4 w-4" />
                Save
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminAuditLogs() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch('/api/admin/audit-logs?limit=120')
      .then(setLogs)
      .catch((err) => toast.error(err.message))
      .finally(() => setLoading(false));
  }, [toast]);

  if (loading) return <LoadingState />;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#10264A]">Audit Logs</h2>
        <p className="text-sm text-slate-500">
          Immutable log of logins, inventory updates, reservations, issuances, returns, and sales.
        </p>
      </div>
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-sm">
            <thead className="bg-[#F6F8FC] text-left text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Timestamp</th>
                <th className="px-5 py-3">Actor</th>
                <th className="px-5 py-3">Action</th>
                <th className="px-5 py-3">Entity</th>
                <th className="px-5 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap px-5 py-3 text-xs text-slate-500">
                    {formatDateTime(l.created_at)}
                  </td>
                  <td className="px-5 py-3 text-xs">
                    <p className="font-medium text-[#10264A]">{l.actor_name}</p>
                    <p className="text-slate-400">{l.actor_role}</p>
                  </td>
                  <td className="px-5 py-3 font-mono text-xs font-semibold text-[#3978D5]">
                    {l.action}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-600">
                    {l.entity_type} #{l.entity_id || '—'}
                  </td>
                  <td className="max-w-xs truncate px-5 py-3 font-mono text-[11px] text-slate-500">
                    {l.details || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function AdminBackups() {
  const toast = useToast();
  const [backups, setBackups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setBackups(await apiFetch('/api/admin/backups'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const createBackup = async () => {
    setCreating(true);
    try {
      const res = await apiFetch('/api/admin/backups', { method: 'POST' });
      toast.success(`Backup created: ${res.filename}`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-[#10264A]">Database Backups</h2>
          <p className="text-sm text-slate-500">
            Generate and download verifiable snapshots of the LIBRIX database.
          </p>
        </div>
        <button type="button" onClick={createBackup} disabled={creating} className="btn-primary">
          <Database className="h-4 w-4" />
          {creating ? 'Creating Snapshot...' : 'Create Backup Now'}
        </button>
      </div>
      {loading ? (
        <LoadingState />
      ) : backups.length === 0 ? (
        <EmptyState icon={Database} title="No backups created yet" />
      ) : (
        <div className="card divide-y divide-slate-100">
          {backups.map((b) => (
            <div key={b.filename} className="flex items-center justify-between gap-4 p-4">
              <div>
                <p className="font-mono text-sm font-semibold text-[#10264A]">{b.filename}</p>
                <p className="text-xs text-slate-500">
                  {(b.size_bytes / 1024).toFixed(1)} KB ·{' '}
                  {new Date(b.created_at * 1000).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  downloadFile(`/api/admin/backups/${b.filename}/download`, b.filename).catch(
                    (err) => toast.error(err.message)
                  )
                }
                className="btn-secondary py-1.5 text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminPortal() {
  const navItems = [
    { to: '/admin', label: 'Analytics & Reports', icon: LayoutDashboard, end: true },
    { to: '/admin/records', label: 'Inventory & Circulation', icon: BookOpen },
    { to: '/admin/users', label: 'Users & Permissions', icon: Users },
    { to: '/admin/settings', label: 'System Settings', icon: Settings },
    { to: '/admin/audit-logs', label: 'Audit Logs', icon: FileText },
    { to: '/admin/backups', label: 'Database Backups', icon: Database },
  ];

  return (
    <DashboardLayout title="Administrator Console" roleBadge="Administrator" navItems={navItems}>
      <Routes>
        <Route index element={<AdminOverview />} />
        <Route path="records" element={<AdminRecordsView />} />
        <Route path="users" element={<AdminUserManagement />} />
        <Route path="settings" element={<AdminSystemSettings />} />
        <Route path="audit-logs" element={<AdminAuditLogs />} />
        <Route path="backups" element={<AdminBackups />} />
      </Routes>
    </DashboardLayout>
  );
}
