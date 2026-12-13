import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getRoleHomePath } from '../lib/format';
import { LibrixLogo } from '../components/LibrixLogo';
import { BookCatalogueView } from '../components/BookCatalogueView';

export function ExplorePublicPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <Link to="/">
              <LibrixLogo />
            </Link>
            <Link
              to="/"
              className="hidden items-center gap-1 text-sm text-slate-500 hover:text-navy-900 sm:inline-flex"
            >
              <ArrowLeft className="h-4 w-4" />
              Home
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            {user ? (
              <Link to={getRoleHomePath(user.role)} className="btn-primary">
                My Dashboard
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

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-6">
          <h1 className="text-2xl font-bold tracking-tight text-navy-900">
            Digital Book Catalogue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect every physical copy by accession number and reserve available books for 24
            hours.
          </p>
        </div>
        <BookCatalogueView />
      </main>
    </div>
  );
}
