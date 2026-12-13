import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowUpDown,
  BookOpen,
  Filter,
  Search,
  ShoppingBag,
  Tag,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { formatCurrency } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { BookCover, EmptyState, LoadingState } from './UI';

export function BookCatalogueView() {
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [books, setBooks] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [sortBy, setSortBy] = useState('recent');
  const [accessionFilter, setAccessionFilter] = useState('');
  const [authorFilter, setAuthorFilter] = useState('');
  const [isbnFilter, setIsbnFilter] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const fetchCatalogue = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchTerm.trim()) params.set('q', searchTerm.trim());
      if (selectedCategory && selectedCategory !== 'all') params.set('category', selectedCategory);
      if (accessionFilter.trim()) params.set('accession_number', accessionFilter.trim());
      if (authorFilter.trim()) params.set('author', authorFilter.trim());
      if (isbnFilter.trim()) params.set('isbn', isbnFilter.trim());
      if (availableOnly) params.set('available_only', 'true');
      if (sortBy) params.set('sort', sortBy);

      const [bookData, catData] = await Promise.all([
        apiFetch(`/api/books?${params.toString()}`),
        apiFetch('/api/books/categories'),
      ]);
      setBooks(bookData);
      setCategories(catData);
      setPage(1);
    } catch (err) {
      toast.error(err.message || 'Failed to load book catalogue.');
    } finally {
      setLoading(false);
    }
  }, [searchTerm, selectedCategory, sortBy, accessionFilter, authorFilter, isbnFilter, availableOnly, toast]);

  useEffect(() => {
    const timer = setTimeout(fetchCatalogue, 220);
    const totalPages = Math.max(1, Math.ceil(books.length / pageSize));
  const pagedBooks = books.slice((page - 1) * pageSize, page * pageSize);

  return () => clearTimeout(timer);
  }, [fetchCatalogue]);

  const clearFilters = () => {
    setSearchTerm('');
    setSelectedCategory('all');
    setSortBy('recent');
    setAccessionFilter('');
    setAuthorFilter('');
    setIsbnFilter('');
    setAvailableOnly(false);
  };

  const openBookDetails = (bookId) => {
    if (user?.role === 'STUDENT') {
      navigate(`/student/books/${bookId}`);
    } else {
      navigate(`/books/${bookId}`);
    }
  };

  const totalPages = Math.max(1, Math.ceil(books.length / pageSize));
  const pagedBooks = books.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-5">
      {/* Search, Category, Sort & Filter Bar */}
      <div className="card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by book title, author, ISBN, category, or accession number (e.g. #10285)..."
              className="input-field pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="input-field w-auto min-w-[155px]"
              aria-label="Filter by category"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="relative flex items-center">
              <ArrowUpDown className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-slate-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="input-field w-auto pl-8"
                aria-label="Sort books"
              >
                <option value="recent">Recently Added</option>
                <option value="title_asc">Title (A–Z)</option>
                <option value="title_desc">Title (Z–A)</option>
                <option value="author_asc">Author (A–Z)</option>
                <option value="available_desc">Most Available</option>
              </select>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-[#F6F8FC] px-3 py-2.5 text-xs font-medium text-[#202B3C]">
              <input
                type="checkbox"
                checked={availableOnly}
                onChange={(e) => setAvailableOnly(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#3978D5] focus:ring-[#3978D5]"
              />
              Available only
            </label>

            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className={`btn-secondary py-2.5 text-xs ${
                showAdvanced ? 'border-[#3978D5] bg-[#EAF2FF] text-[#10264A]' : ''
              }`}
            >
              <Filter className="h-3.5 w-3.5" />
              Advanced
            </button>
          </div>
        </div>

        {showAdvanced && (
          <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Author</label>
              <input
                type="text"
                value={authorFilter}
                onChange={(e) => setAuthorFilter(e.target.value)}
                placeholder="e.g. Cormen"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">ISBN</label>
              <input
                type="text"
                value={isbnFilter}
                onChange={(e) => setIsbnFilter(e.target.value)}
                placeholder="e.g. 978-0262046305"
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                Accession Number
              </label>
              <input
                type="text"
                value={accessionFilter}
                onChange={(e) => setAccessionFilter(e.target.value)}
                placeholder="e.g. 10285"
                className="input-field font-mono"
              />
            </div>
            <div className="flex items-end">
              <button type="button" onClick={clearFilters} className="btn-secondary w-full">
                Reset All Filters
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Results count */}
      {!loading && books.length > 0 && (
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>
            Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, books.length)} of{' '}
            {books.length} title{books.length === 1 ? '' : 's'}
          </span>
          {totalPages > 1 && (
            <span>
              Page {page} of {totalPages}
            </span>
          )}
        </div>
      )}

      {/* Results Grid */}
      {loading ? (
        <LoadingState label="Searching LIBRIX digital catalogue..." />
      ) : books.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No matching books found"
          description="Try adjusting your search query, category, or accession number filter."
          action={
            <button type="button" onClick={clearFilters} className="btn-secondary">
              Clear Filters
            </button>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {pagedBooks.map((book) => (
            <div
              key={book.id}
              className="card flex flex-col overflow-hidden transition-all hover:border-[#3978D5]/40 hover:shadow-card"
            >
              <div className="flex gap-4 p-5">
                <BookCover
                  src={book.cover_url}
                  title={book.title}
                  className="h-32 w-24 shrink-0"
                />

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-[#EAF2FF] px-2 py-0.5 text-[11px] font-semibold text-[#10264A]">
                      <Tag className="h-3 w-3 text-[#3978D5]" />
                      {book.category}
                    </span>
                    {book.eligible_for_sale && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#238653]/10 px-2 py-0.5 text-[11px] font-semibold text-[#238653]">
                        <ShoppingBag className="h-3 w-3" />
                        Buyable {book.sale_price ? formatCurrency(book.sale_price) : ''}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-2 line-clamp-2 text-base font-semibold leading-snug text-[#10264A]">
                    {book.title}
                  </h3>
                  <p className="mt-0.5 truncate text-xs text-slate-600">{book.author}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    {book.publisher} · {book.edition}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">ISBN: {book.isbn}</p>
                </div>
              </div>

              {/* Copy Availability Preview */}
              <div className="mt-auto border-t border-slate-100 bg-[#F6F8FC] px-5 py-3.5">
                <div className="mb-2.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600">
                    Physical Copies ({book.total_copies})
                  </span>
                  <span
                    className={`font-semibold ${
                      book.available_copies > 0 ? 'text-[#238653]' : 'text-[#D99A32]'
                    }`}
                  >
                    {book.available_copies > 0
                      ? `${book.available_copies} Available`
                      : `Waitlist (${book.waiting_list_count || 0})`}
                  </span>
                </div>

                <div className="mb-3 flex flex-wrap gap-1.5">
                  {book.copies.slice(0, 4).map((c) => (
                    <span
                      key={c.id}
                      className={`inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${
                        c.status === 'AVAILABLE'
                          ? 'bg-[#238653]/10 text-[#238653]'
                          : c.status === 'RESERVED'
                          ? 'bg-[#D99A32]/15 text-[#9E6A12]'
                          : c.status === 'ISSUED'
                          ? 'bg-[#EAF2FF] text-[#10264A]'
                          : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      #{c.accession_number} · {c.status}
                    </span>
                  ))}
                  {book.copies.length > 4 && (
                    <span className="text-[11px] text-slate-500">
                      +{book.copies.length - 4} more
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => openBookDetails(book.id)}
                  className="btn-navy w-full py-2 text-xs"
                >
                  View Details
                </button>
              </div>
            </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary py-1.5 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={`h-8 w-8 rounded-lg font-semibold transition-colors ${
                      n === page
                        ? 'bg-[#10264A] text-white'
                        : 'text-slate-600 hover:bg-[#EAF2FF] hover:text-[#10264A]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn-secondary py-1.5 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
