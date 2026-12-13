import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Clock,
  CreditCard,
  GraduationCap,
  Layers,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { getRoleHomePath } from '../lib/format';
import { LibrixLogo } from '../components/LibrixLogo';
import { StatusBadge } from '../components/UI';

export function LandingPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState(null);
  const [featuredBooks, setFeaturedBooks] = useState([]);

  useEffect(() => {
    apiFetch('/api/dashboard/public-stats')
      .then(setStats)
      .catch(() => {});
    apiFetch('/api/books?limit=4')
      .then(setFeaturedBooks)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Public Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/">
            <LibrixLogo />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 md:flex">
            <a href="#top" className="transition-colors hover:text-navy-900">
              Home
            </a>
            <Link to="/explore" className="transition-colors hover:text-navy-900">
              Explore Books
            </Link>
            <a href="#about" className="transition-colors hover:text-navy-900">
              About
            </a>
            <a href="#features" className="transition-colors hover:text-navy-900">
              Features
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {user ? (
              <Link to={getRoleHomePath(user.role)} className="btn-primary">
                Go to Dashboard
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  Login
                </Link>
                <Link to="/register" className="btn-primary">
                  Register
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="relative overflow-hidden border-b border-slate-100 bg-slate-50/60">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-royal-200 bg-royal-50 px-3 py-1 text-xs font-semibold text-royal-700">
              <Sparkles className="h-3.5 w-3.5" />
              Smart Digital Library Management
            </div>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight text-navy-900 sm:text-5xl">
              Your Library. <span className="text-royal-600">One Digital Space.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Discover, reserve and manage your library books effortlessly. A smarter way to connect
              students with their college library.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link to="/explore" className="btn-primary px-6 py-3 text-sm">
                Explore Books
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? getRoleHomePath(user.role) : '/register'}
                className="btn-secondary px-6 py-3 text-sm"
              >
                Get Started
              </Link>
            </div>

            {stats && (
              <div className="mt-10 grid grid-cols-3 gap-6 border-t border-slate-200 pt-7">
                <div>
                  <p className="text-2xl font-bold text-navy-900">{stats.total_titles}</p>
                  <p className="text-xs text-slate-500">Catalogued Titles</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-emerald-600">{stats.available_copies}</p>
                  <p className="text-xs text-slate-500">Copies Available Now</p>
                </div>
                <div>
                  <p className="text-2xl font-bold text-navy-900">{stats.total_students}</p>
                  <p className="text-xs text-slate-500">Registered Students</p>
                </div>
              </div>
            )}
          </div>

          {/* Modern SaaS Visual Illustration */}
          <div className="lg:col-span-6">
            <div className="relative rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-navy-900 text-white">
                    <BookMarked className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-navy-900">Live Copy Inventory</p>
                    <p className="text-xs text-slate-500">Accession-level real-time tracking</p>
                  </div>
                </div>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                  Live Sync
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                {[
                  { acc: '#10285', title: "Harry Potter & the Philosopher's Stone", status: 'AVAILABLE' },
                  { acc: '#10286', title: "Harry Potter & the Philosopher's Stone", status: 'ISSUED' },
                  { acc: '#10287', title: "Harry Potter & the Philosopher's Stone", status: 'RESERVED' },
                ].map((row) => (
                  <div
                    key={row.acc}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-navy-900">{row.title}</p>
                      <p className="font-mono text-xs text-slate-500">Accession {row.acc}</p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                ))}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-navy-900 p-4 text-white">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10">
                    <QrCode className="h-5 w-5 text-royal-200" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold">Digital Library Card</p>
                    <p className="font-mono text-[11px] text-slate-300">QR Desk Verification</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-500/20">
                    <Clock className="h-5 w-5 text-emerald-300" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold">24h Smart Hold</p>
                    <p className="text-[11px] text-slate-300">Auto-release on expiry</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 1. How LIBRIX Works */}
      <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-royal-600">
            Simple 4-Step Workflow
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
            How LIBRIX Works
          </h2>
          <p className="mt-3 text-sm text-slate-600">
            From instant discovery to QR desk pickup and optional book ownership — everything happens
            in one unified college library system.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              step: '01',
              title: 'Register & Get Your Digital Card',
              desc: 'Create your student profile with your USN and immediately receive a unique QR-enabled Digital Library Card.',
              icon: CreditCard,
            },
            {
              step: '02',
              title: 'Inspect Physical Copies',
              desc: 'Search by title, author, ISBN, or accession number to see exact shelf availability of every physical copy.',
              icon: BookOpen,
            },
            {
              step: '03',
              title: 'Reserve for 24 Hours',
              desc: 'Hold an available copy online for 24 hours. Expired holds automatically return to the catalogue.',
              icon: Clock,
            },
            {
              step: '04',
              title: 'Scan, Borrow, Return or Purchase',
              desc: 'Show your QR card at the desk for a 14-day issue — then return on time or request to purchase eligible copies.',
              icon: QrCode,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="card p-6">
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-50 text-royal-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-300">{item.step}</span>
                </div>
                <h3 className="mt-4 text-base font-semibold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. Explore the Library (Live Preview from DB) */}
      <section className="border-y border-slate-100 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-royal-600">
                Live Digital Catalogue
              </span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">
                Explore the Library
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                Real-time titles and individual copy availability synced directly from the library
                database.
              </p>
            </div>
            <Link to="/explore" className="btn-secondary">
              Browse Full Catalogue
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featuredBooks.map((book) => (
              <div key={book.id} className="card flex flex-col overflow-hidden">
                <div className="h-40 w-full overflow-hidden bg-navy-50">
                  {book.cover_url ? (
                    <img
                      src={book.cover_url}
                      alt={book.title}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-navy-600">
                      <BookOpen className="h-8 w-8 opacity-40" />
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-royal-600">
                    {book.category}
                  </span>
                  <h3 className="mt-1 line-clamp-2 text-sm font-semibold text-navy-900">
                    {book.title}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-slate-500">{book.author}</p>
                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="text-slate-500">{book.total_copies} copies</span>
                    <span
                      className={`font-semibold ${
                        book.available_copies > 0 ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      {book.available_copies} available
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Key Features */}
      <section id="features" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <span className="text-xs font-semibold uppercase tracking-wider text-royal-600">
            Built for Modern Campuses
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-navy-900">Key Features</h2>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: Layers,
              title: 'Individual Accession Tracking',
              desc: 'Every physical copy is uniquely tracked by accession number across AVAILABLE, RESERVED, ISSUED, and SOLD states.',
            },
            {
              icon: Clock,
              title: '24-Hour Automated Reservations',
              desc: 'Concurrency-safe reservations prevent double booking and automatically expire uncollected holds after 24 hours.',
            },
            {
              icon: QrCode,
              title: 'Digital Library Cards & QR Scan',
              desc: 'Replace plastic cards with instant QR digital passes that librarians scan to verify identity and active holds.',
            },
            {
              icon: ShoppingBag,
              title: 'Return-or-Purchase Workflow',
              desc: 'Students can request to buy eligible borrowed copies; librarians verify payment to complete official inventory sales.',
            },
            {
              icon: ShieldCheck,
              title: 'Role-Based Access & Audit Trail',
              desc: 'Strict separation between Student, Librarian, and Administrator portals backed by JWT security and full audit logs.',
            },
            {
              icon: BarChart3,
              title: 'Real-Time Analytics & Reminders',
              desc: 'Automated 3-day, due-date, and overdue reminders alongside live executive charts for college administration.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="card p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy-800">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-navy-900">{feat.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. Why LIBRIX? */}
      <section id="about" className="bg-navy-900 py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-royal-200">
                Why LIBRIX?
              </span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight">
                Eliminate Paper Registers & Manual Guesswork
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-300">
                Traditional college libraries rely on paper logbooks, outdated card files, and manual
                due-date calculations. LIBRIX replaces fragmented workflows with one reliable,
                transactional digital platform built for academic accountability.
              </p>
              <div className="mt-6 space-y-3">
                {[
                  'Zero double-bookings with atomic database locking',
                  '14-day return deadlines calculated automatically upon pickup',
                  'Complete transaction history linked to physical accession numbers',
                  'Ready for college management review with live KPI dashboards',
                ].map((point) => (
                  <div key={point} className="flex items-center gap-2.5 text-sm text-slate-200">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    {point}
                  </div>
                ))}
              </div>
            </div>

            {/* 5. Student Benefits & 6. Librarian Benefits */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-royal-600/30 text-royal-200">
                  <GraduationCap className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold">Student Benefits</h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
                  <li>• Instant Digital Library Card with QR code</li>
                  <li>• Check exact physical copy availability online</li>
                  <li>• Reserve books before walking to the library</li>
                  <li>• Live return countdown & due reminders</li>
                  <li>• Request to purchase eligible borrowed books</li>
                </ul>
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                  <Users className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold">Librarian Benefits</h3>
                <ul className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
                  <li>• Fast QR scan & Digital Card ID lookup</li>
                  <li>• One-click reservation pickup & return desk</li>
                  <li>• Accession-level inventory management</li>
                  <li>• Automated overdue tracking & alerts</li>
                  <li>• Structured purchase review & sale logging</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
            <div className="md:col-span-2">
              <LibrixLogo />
              <p className="mt-3 max-w-sm text-sm text-slate-500">
                Your Library. One Digital Space. Smart Digital Library Management designed for
                modern college campuses.
              </p>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-navy-900">
                Platform
              </h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>
                  <Link to="/explore" className="hover:text-royal-600">
                    Explore Books
                  </Link>
                </li>
                <li>
                  <Link to="/login" className="hover:text-royal-600">
                    Portal Login
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-royal-600">
                    Student Registration
                  </Link>
                </li>
              </ul>
            </div>
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-navy-900">
                Contact & Support
              </h4>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                <li>Central Academic Library Desk</li>
                <li>library@librix.edu</li>
                <li>Mon – Sat · 8:00 AM – 8:00 PM</li>
              </ul>
            </div>
          </div>
          <div className="mt-10 border-t border-slate-100 pt-6 text-center text-xs text-slate-400">
            © {new Date().getFullYear()} LIBRIX — Smart Digital Library Management System. All
            rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
