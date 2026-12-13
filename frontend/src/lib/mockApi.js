// Complete in-memory (localStorage-persisted) mock backend for standalone Vercel deployment.
// Implements 100% parity with the LIBRIX FastAPI backend endpoints and response schemas.

import QRCode from 'qrcode';
import { createInitialMockDb, formatShelfLocation } from './mockSeed.js';

const STORAGE_KEY = 'librix_standalone_mock_db_v1';
const STUDENT_ID_REGEX = /^[A-Za-z0-9]{10}$/;
const ALLOWED_CONDITIONS = new Set(['GOOD', 'MINOR_DAMAGE', 'DAMAGED', 'MAINTENANCE']);

let memoryDb = null;
const qrCache = new Map();

function loadDb() {
  if (memoryDb) return memoryDb;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.books)) {
          memoryDb = parsed;
          return memoryDb;
        }
      }
    }
  } catch {
    // Fallback to pure in-memory store
  }
  memoryDb = createInitialMockDb();
  saveDb();
  return memoryDb;
}

function saveDb() {
  if (!memoryDb) return;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryDb));
    }
  } catch {
    // Ignore quota / unavailable localStorage errors
  }
}

export function resetMockDatabase() {
  memoryDb = createInitialMockDb();
  saveDb();
  return memoryDb;
}

function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function makeError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  err.data = { detail: message };
  return err;
}

function getIntSetting(db, key, fallback) {
  const row = db.system_settings.find((s) => s.key === key);
  if (!row) return fallback;
  const n = parseInt(row.value, 10);
  return Number.isNaN(n) ? fallback : n;
}

function addNotification(db, userId, title, message, type = 'INFO') {
  db.notifications.push({
    id: nextId(db.notifications),
    user_id: userId,
    title,
    message,
    type,
    is_read: false,
    created_at: new Date().toISOString(),
  });
}

function notifyLibrarians(db, title, message, type = 'INFO') {
  db.users
    .filter((u) => u.role === 'LIBRARIAN' && u.is_active)
    .forEach((lib) => addNotification(db, lib.id, title, message, type));
}

function logAudit(db, actorUserId, action, entityType, entityId, details = null) {
  db.audit_logs.push({
    id: nextId(db.audit_logs),
    actor_user_id: actorUserId ?? null,
    action,
    entity_type: entityType,
    entity_id: entityId !== undefined && entityId !== null ? String(entityId) : null,
    details: details ? (typeof details === 'string' ? details : JSON.stringify(details)) : null,
    ip_address: 'browser-standalone',
    created_at: new Date().toISOString(),
  });
}

function recordConditionChange(db, copyId, prevCond, newCond, actorId, notes) {
  db.condition_history.push({
    id: nextId(db.condition_history),
    book_copy_id: copyId,
    previous_condition: prevCond || null,
    new_condition: newCond,
    notes: notes || null,
    recorded_by_id: actorId ?? null,
    created_at: new Date().toISOString(),
  });
}

// --- Auth Helpers ---

function createMockToken(user, rememberMe = true) {
  const ttlMs = (rememberMe ? 7 * 24 : 12) * 3600 * 1000;
  return `librix-mock.${user.id}.${user.role}.${Date.now() + ttlMs}`;
}

function getUserFromToken(db, token) {
  if (!token) return null;
  const parts = String(token).split('.');
  if (parts.length !== 4 || parts[0] !== 'librix-mock') return null;
  const userId = Number(parts[1]);
  const exp = Number(parts[3]);
  if (Number.isNaN(userId) || Number.isNaN(exp) || Date.now() > exp) return null;
  return db.users.find((u) => u.id === userId) || null;
}

function requireAuth(db, token, allowedRoles = null) {
  const user = getUserFromToken(db, token);
  if (!user) {
    throw makeError('Authentication required. Please sign in again.', 401);
  }
  if (!user.is_active) {
    throw makeError('Account is deactivated. Please contact the library administrator.', 403);
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    throw makeError(`Access denied. Required role: ${allowedRoles.join(', ')}.`, 403);
  }
  return user;
}

function requireStudent(db, token) {
  const user = requireAuth(db, token, ['STUDENT']);
  const student = db.students.find((s) => s.user_id === user.id);
  if (!student) throw makeError('Student profile not found.', 404);
  return { user, student };
}

function serializeUser(db, user) {
  const sp = db.students.find((s) => s.user_id === user.id) || null;
  const lp = db.librarians.find((l) => l.user_id === user.id) || null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    full_name: user.full_name,
    phone: user.phone || null,
    is_active: Boolean(user.is_active),
    created_at: user.created_at,
    student_profile: sp ? { ...sp } : null,
    librarian_profile: lp ? { ...lp } : null,
  };
}

async function generateQrDataUrl(payload) {
  if (qrCache.has(payload)) return qrCache.get(payload);
  try {
    const url = await QRCode.toDataURL(payload, {
      color: { dark: '#10264A', light: '#FFFFFF' },
      margin: 2,
      width: 240,
    });
    qrCache.set(payload, url);
    return url;
  } catch {
    // Fallback crisp SVG data URI if canvas is unavailable (e.g., Node test runner)
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="#fff"/><rect x="16" y="16" width="52" height="52" fill="#10264A"/><rect x="26" y="26" width="32" height="32" fill="#fff"/><rect x="34" y="34" width="16" height="16" fill="#10264A"/><rect x="132" y="16" width="52" height="52" fill="#10264A"/><rect x="142" y="26" width="32" height="32" fill="#fff"/><rect x="150" y="34" width="16" height="16" fill="#10264A"/><rect x="16" y="132" width="52" height="52" fill="#10264A"/><rect x="26" y="142" width="32" height="32" fill="#fff"/><rect x="34" y="150" width="16" height="16" fill="#10264A"/><rect x="86" y="86" width="28" height="28" fill="#3978D5"/><text x="100" y="186" text-anchor="middle" font-family="monospace" font-size="10" fill="#10264A">LIBRIX QR</text></svg>`;
    const fallback = `data:image/svg+xml;base64,${btoa(svg)}`;
    qrCache.set(payload, fallback);
    return fallback;
  }
}

async function buildCardDict(student, user) {
  const qrPayload = `LIBRIX:CARD:${student.qr_verification_token}`;
  return {
    digital_card_id: student.digital_card_id,
    student_name: user.full_name,
    student_id: student.usn,
    usn: student.usn,
    department: student.department,
    semester: student.semester,
    status: user.is_active ? 'ACTIVE' : 'INACTIVE',
    qr_verification_token: student.qr_verification_token,
    qr_payload: qrPayload,
    qr_data_url: await generateQrDataUrl(qrPayload),
  };
}

// --- Background Maintenance Parity ---

function offerCopyToNextWaitlisted(db, copy) {
  if (!copy || copy.status !== 'AVAILABLE') return null;
  const existingOffer = db.waiting_list_entries.find(
    (w) => w.offered_copy_id === copy.id && w.status === 'OFFERED'
  );
  if (existingOffer) return existingOffer;

  const nextEntry = db.waiting_list_entries
    .filter((w) => w.book_id === copy.book_id && w.status === 'WAITING')
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id)[0];

  if (!nextEntry) return null;

  const now = Date.now();
  const offerHours = getIntSetting(db, 'waitlist_offer_hours', 12);
  nextEntry.status = 'OFFERED';
  nextEntry.offered_copy_id = copy.id;
  nextEntry.offered_at = new Date(now).toISOString();
  nextEntry.offer_expires_at = new Date(now + offerHours * 3600 * 1000).toISOString();

  const book = db.books.find((b) => b.id === copy.book_id);
  const st = db.students.find((s) => s.id === nextEntry.student_id);
  if (st) {
    addNotification(
      db,
      st.user_id,
      'Waiting-List Offer Available',
      `Good news! Copy #${copy.accession_number} of '${book?.title || 'Book'}' is now available for you. Claim your reservation from Waiting List within ${offerHours} hours.`,
      'SUCCESS'
    );
  }
  logAudit(db, null, 'WAITLIST_OFFER_SENT', 'waiting_list_entry', nextEntry.id, {
    book_id: copy.book_id,
    copy_id: copy.id,
    accession_number: copy.accession_number,
  });
  return nextEntry;
}

function expireWaitingListOffers(db) {
  const now = Date.now();
  let expired = 0;
  for (const entry of db.waiting_list_entries) {
    if (entry.status === 'OFFERED' && entry.offer_expires_at && new Date(entry.offer_expires_at).getTime() <= now) {
      const freedCopy = db.book_copies.find((c) => c.id === entry.offered_copy_id);
      entry.status = 'EXPIRED';
      entry.offered_copy_id = null;
      const book = db.books.find((b) => b.id === entry.book_id);
      const st = db.students.find((s) => s.id === entry.student_id);
      if (st) {
        addNotification(
          db,
          st.user_id,
          'Waiting-List Offer Expired',
          `Your reservation window for '${book?.title || 'Book'}' expired and the offer moved to the next student in line.`,
          'WARNING'
        );
      }
      expired += 1;
      if (freedCopy && freedCopy.status === 'AVAILABLE') {
        offerCopyToNextWaitlisted(db, freedCopy);
      }
    }
  }
  if (expired) saveDb();
  return expired;
}

function releaseExpiredReservations(db) {
  const now = Date.now();
  let released = 0;
  let dirty = false;
  for (const res of db.reservations) {
    if (res.status !== 'ACTIVE') continue;
    const expMs = new Date(res.expires_at).getTime();
    const copy = db.book_copies.find((c) => c.id === res.book_copy_id);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    const st = db.students.find((s) => s.id === res.student_id);
    if (expMs <= now) {
      res.status = 'EXPIRED';
      if (copy && copy.status === 'RESERVED') {
        copy.status = 'AVAILABLE';
        offerCopyToNextWaitlisted(db, copy);
      }
      if (st) {
        addNotification(
          db,
          st.user_id,
          'Reservation Expired',
          `Your 24-hour reservation (${res.reservation_code}) for '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) expired.`,
          'WARNING'
        );
      }
      released += 1;
      dirty = true;
    } else if (expMs - now <= 3 * 3600 * 1000 && !res.expiring_soon_notified) {
      res.expiring_soon_notified = true;
      dirty = true;
      if (st) {
        addNotification(
          db,
          st.user_id,
          'Reservation Expiring Soon',
          `Your reservation (${res.reservation_code}) for '${book?.title || 'Book'}' expires in under 3 hours.`,
          'REMINDER'
        );
      }
    }
  }
  if (dirty) saveDb();
  return released;
}

function processOverdueAndReminders(db) {
  const now = Date.now();
  let dirty = false;
  for (const rec of db.borrow_records) {
    if (rec.status !== 'ISSUED' && rec.status !== 'OVERDUE') continue;
    const dueMs = new Date(rec.due_date).getTime();
    const deltaMs = dueMs - now;
    const copy = db.book_copies.find((c) => c.id === rec.book_copy_id);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    const st = db.students.find((s) => s.id === rec.student_id);
    const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;

    if (deltaMs < 0) {
      if (rec.status !== 'OVERDUE') {
        rec.status = 'OVERDUE';
        dirty = true;
      }
      if (!rec.reminder_overdue_sent && st) {
        addNotification(
          db,
          st.user_id,
          'Book Overdue',
          `'${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) is overdue. Please return it promptly.`,
          'OVERDUE'
        );
        notifyLibrarians(
          db,
          'Book Overdue',
          `${stUser?.full_name || 'Student'} (${st.usn}) has an overdue copy: '${book?.title || 'Book'}' (#${copy?.accession_number || ''}).`,
          'OVERDUE'
        );
        rec.reminder_overdue_sent = true;
        dirty = true;
      }
    } else if (deltaMs <= 24 * 3600 * 1000 && !rec.reminder_due_sent && st) {
      addNotification(
        db,
        st.user_id,
        'Due-Date Reminder',
        `Reminder: '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) is due today.`,
        'REMINDER'
      );
      rec.reminder_due_sent = true;
      dirty = true;
    } else if (deltaMs <= 3 * 86400 * 1000 && !rec.reminder_3d_sent && st) {
      addNotification(
        db,
        st.user_id,
        'Three-Day Return Reminder',
        `Friendly reminder: '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) is due within 3 days.`,
        'REMINDER'
      );
      rec.reminder_3d_sent = true;
      dirty = true;
    }
  }
  if (dirty) saveDb();
}

function runMaintenance(db) {
  releaseExpiredReservations(db);
  expireWaitingListOffers(db);
  processOverdueAndReminders(db);
}

// --- Serializers ---

function serializeBook(db, book) {
  const copies = db.book_copies
    .filter((c) => c.book_id === book.id)
    .sort((a, b) => a.accession_number.localeCompare(b.accession_number));
  const wlCount = db.waiting_list_entries.filter(
    (w) => w.book_id === book.id && (w.status === 'WAITING' || w.status === 'OFFERED')
  ).length;
  return {
    ...book,
    total_copies: copies.length,
    available_copies: copies.filter((c) => c.status === 'AVAILABLE').length,
    reserved_copies: copies.filter((c) => c.status === 'RESERVED').length,
    issued_copies: copies.filter((c) => c.status === 'ISSUED').length,
    sold_copies: copies.filter((c) => c.status === 'SOLD').length,
    maintenance_copies: copies.filter((c) => c.status === 'MAINTENANCE').length,
    waiting_list_count: wlCount,
    copies: copies.map((c) => ({ ...c })),
  };
}

function serializeReservation(db, res) {
  const st = db.students.find((s) => s.id === res.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const copy = db.book_copies.find((c) => c.id === res.book_copy_id);
  const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
  const rem =
    res.status === 'ACTIVE'
      ? Math.max(0, Math.floor((new Date(res.expires_at).getTime() - Date.now()) / 1000))
      : 0;
  return {
    id: res.id,
    reservation_code: res.reservation_code,
    student_id: res.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    book_copy_id: res.book_copy_id,
    accession_number: copy?.accession_number || '',
    book_id: book?.id || 0,
    book_title: book?.title || 'Book',
    book_author: book?.author || '',
    book_isbn: book?.isbn || '',
    book_cover_url: book?.cover_url || null,
    shelf_location: copy?.shelf_location || '',
    status: res.status,
    reserved_at: res.reserved_at,
    expires_at: res.expires_at,
    collected_at: res.collected_at || null,
    remaining_seconds: rem,
  };
}

function serializeBorrow(db, rec) {
  const st = db.students.find((s) => s.id === rec.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const copy = db.book_copies.find((c) => c.id === rec.book_copy_id);
  const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
  const issuedBy = db.users.find((u) => u.id === rec.issued_by_id);
  const returnedBy = rec.returned_by_id ? db.users.find((u) => u.id === rec.returned_by_id) : null;

  const isActive = rec.status === 'ISSUED' || rec.status === 'OVERDUE';
  const deltaSecs = isActive
    ? Math.floor((new Date(rec.due_date).getTime() - Date.now()) / 1000)
    : 0;
  const remainingDays = isActive ? Math.ceil(deltaSecs / 86400) : 0;
  const isOverdue = isActive && deltaSecs < 0;
  const isDueSoon = isActive && !isOverdue && deltaSecs <= 3 * 86400;

  let displayStatus = 'ACTIVE';
  if (rec.status === 'RETURNED') displayStatus = 'RETURNED';
  else if (rec.status === 'PURCHASED') displayStatus = 'PURCHASED';
  else if (isOverdue) displayStatus = 'OVERDUE';
  else if (isDueSoon) displayStatus = 'DUE SOON';

  const prs = db.purchase_requests
    .filter((p) => p.borrow_record_id === rec.id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const rrs = db.renewal_requests
    .filter((r) => r.borrow_record_id === rec.id)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const eligible = Boolean(copy?.eligible_for_sale || book?.eligible_for_sale);
  const price = copy?.sale_price ?? book?.sale_price ?? null;

  return {
    id: rec.id,
    student_id: rec.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    book_copy_id: rec.book_copy_id,
    accession_number: copy?.accession_number || '',
    book_id: book?.id || 0,
    book_title: book?.title || 'Book',
    book_author: book?.author || '',
    book_isbn: book?.isbn || '',
    book_cover_url: book?.cover_url || null,
    eligible_for_sale: eligible,
    sale_price: price,
    reservation_id: rec.reservation_id || null,
    issued_by_name: issuedBy?.full_name || 'System',
    returned_by_name: returnedBy?.full_name || null,
    issued_at: rec.issued_at,
    due_date: rec.due_date,
    returned_at: rec.returned_at || null,
    status: isOverdue ? 'OVERDUE' : rec.status,
    display_status: displayStatus,
    remaining_seconds: deltaSecs,
    remaining_days: remainingDays,
    is_overdue: isOverdue,
    is_due_soon: isDueSoon,
    has_pending_purchase_request: prs.some((p) => p.status === 'PENDING'),
    purchase_request_status: prs[0]?.status || null,
    renewal_count: rec.renewal_count || 0,
    has_pending_renewal_request: rrs.some((r) => r.status === 'PENDING'),
    renewal_request_status: rrs[0]?.status || null,
  };
}

function serializePurchaseRequest(db, pr) {
  const st = db.students.find((s) => s.id === pr.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const copy = db.book_copies.find((c) => c.id === pr.book_copy_id);
  const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
  const reviewer = pr.reviewed_by_id ? db.users.find((u) => u.id === pr.reviewed_by_id) : null;
  return {
    id: pr.id,
    borrow_record_id: pr.borrow_record_id,
    student_id: pr.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    book_copy_id: pr.book_copy_id,
    accession_number: copy?.accession_number || '',
    book_title: book?.title || 'Book',
    book_author: book?.author || '',
    status: pr.status,
    requested_price: pr.requested_price,
    student_note: pr.student_note || null,
    reviewed_by_name: reviewer?.full_name || null,
    reviewed_at: pr.reviewed_at || null,
    librarian_note: pr.librarian_note || null,
    created_at: pr.created_at,
  };
}

function serializeSale(db, s) {
  const st = db.students.find((x) => x.id === s.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const copy = db.book_copies.find((c) => c.id === s.book_copy_id);
  const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
  const proc = db.users.find((u) => u.id === s.processed_by_id);
  return {
    id: s.id,
    purchase_request_id: s.purchase_request_id,
    student_id: s.student_id,
    student_name: stUser?.full_name || 'Student',
    student_card_id: st?.digital_card_id || '',
    book_copy_id: s.book_copy_id,
    accession_number: copy?.accession_number || '',
    book_title: book?.title || 'Book',
    processed_by_name: proc?.full_name || 'Librarian',
    sale_price: s.sale_price,
    payment_reference: s.payment_reference,
    sold_at: s.sold_at,
  };
}

function computeQueuePosition(db, entry) {
  if (entry.status === 'OFFERED') return 1;
  if (entry.status !== 'WAITING') return null;
  const active = db.waiting_list_entries
    .filter((w) => w.book_id === entry.book_id && (w.status === 'OFFERED' || w.status === 'WAITING'))
    .sort((a, b) => new Date(a.created_at) - new Date(b.created_at) || a.id - b.id);
  const idx = active.findIndex((w) => w.id === entry.id);
  return idx >= 0 ? idx + 1 : null;
}

function serializeWaitlist(db, entry) {
  const book = db.books.find((b) => b.id === entry.book_id);
  const st = db.students.find((s) => s.id === entry.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const copy = entry.offered_copy_id
    ? db.book_copies.find((c) => c.id === entry.offered_copy_id)
    : null;
  const rem =
    entry.status === 'OFFERED' && entry.offer_expires_at
      ? Math.max(0, Math.floor((new Date(entry.offer_expires_at).getTime() - Date.now()) / 1000))
      : 0;
  return {
    id: entry.id,
    book_id: entry.book_id,
    book_title: book?.title || 'Book',
    book_author: book?.author || '',
    book_isbn: book?.isbn || '',
    book_category: book?.category || '',
    book_cover_url: book?.cover_url || null,
    student_id: entry.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    status: entry.status,
    queue_position: computeQueuePosition(db, entry),
    offered_copy_id: entry.offered_copy_id || null,
    offered_accession_number: copy?.accession_number || null,
    offered_at: entry.offered_at || null,
    offer_expires_at: entry.offer_expires_at || null,
    offer_remaining_seconds: rem,
    created_at: entry.created_at,
  };
}

function serializeRenewal(db, req) {
  const st = db.students.find((s) => s.id === req.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const borrow = db.borrow_records.find((b) => b.id === req.borrow_record_id);
  const copy = borrow ? db.book_copies.find((c) => c.id === borrow.book_copy_id) : null;
  const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
  const reviewer = req.reviewed_by_id ? db.users.find((u) => u.id === req.reviewed_by_id) : null;
  return {
    id: req.id,
    borrow_record_id: req.borrow_record_id,
    student_id: req.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    book_id: book?.id || 0,
    book_title: book?.title || 'Book',
    book_author: book?.author || '',
    accession_number: copy?.accession_number || '',
    requested_days: req.requested_days,
    reason: req.reason || null,
    status: req.status,
    previous_due_date: req.previous_due_date,
    new_due_date: req.new_due_date || null,
    reviewed_by_name: reviewer?.full_name || null,
    reviewed_at: req.reviewed_at || null,
    librarian_note: req.librarian_note || null,
    created_at: req.created_at,
  };
}

function serializeSuggestion(db, s) {
  const st = db.students.find((x) => x.id === s.student_id);
  const stUser = st ? db.users.find((u) => u.id === st.user_id) : null;
  const reviewer = s.reviewed_by_id ? db.users.find((u) => u.id === s.reviewed_by_id) : null;
  return {
    id: s.id,
    student_id: s.student_id,
    student_name: stUser?.full_name || 'Student',
    student_usn: st?.usn || '',
    student_card_id: st?.digital_card_id || '',
    title: s.title,
    author: s.author,
    isbn: s.isbn || null,
    reason: s.reason,
    status: s.status,
    reviewed_by_name: reviewer?.full_name || null,
    reviewed_at: s.reviewed_at || null,
    librarian_note: s.librarian_note || null,
    created_at: s.created_at,
  };
}

function buildAnalyticsCharts(db) {
  const now = new Date();
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthKeys = [];
  let y = now.getUTCFullYear();
  let m = now.getUTCMonth() + 1;
  for (let i = 0; i < 6; i++) {
    monthKeys.push(`${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`);
    m -= 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
  }
  monthKeys.reverse();

  const borrowsByMonth = Object.fromEntries(monthKeys.map((k) => [k, { borrows: 0, returns: 0 }]));
  for (const b of db.borrow_records) {
    const ik = b.issued_at.slice(0, 7);
    if (borrowsByMonth[ik]) borrowsByMonth[ik].borrows += 1;
    if (b.returned_at && b.status === 'RETURNED') {
      const rk = b.returned_at.slice(0, 7);
      if (borrowsByMonth[rk]) borrowsByMonth[rk].returns += 1;
    }
  }
  const monthly_borrowing_trends = monthKeys.map((mk) => ({
    month: `${monthNames[Number(mk.slice(5)) - 1]} ${mk.slice(2, 4)}`,
    borrows: borrowsByMonth[mk].borrows,
    returns: borrowsByMonth[mk].returns,
  }));

  const borrowCounts = new Map();
  for (const b of db.borrow_records) {
    const copy = db.book_copies.find((c) => c.id === b.book_copy_id);
    if (!copy) continue;
    borrowCounts.set(copy.book_id, (borrowCounts.get(copy.book_id) || 0) + 1);
  }
  const popular_books = Array.from(borrowCounts.entries())
    .map(([bookId, cnt]) => {
      const bk = db.books.find((x) => x.id === bookId);
      const t = bk?.title || 'Book';
      return { title: t.length > 26 ? `${t.slice(0, 26)}…` : t, full_title: t, borrows: cnt };
    })
    .sort((a, b) => b.borrows - a.borrows)
    .slice(0, 6);

  const reqCounts = new Map();
  for (const r of db.reservations) {
    const copy = db.book_copies.find((c) => c.id === r.book_copy_id);
    if (copy) reqCounts.set(copy.book_id, (reqCounts.get(copy.book_id) || 0) + 1);
  }
  for (const w of db.waiting_list_entries) {
    reqCounts.set(w.book_id, (reqCounts.get(w.book_id) || 0) + 1);
  }
  const most_requested_books = Array.from(reqCounts.entries())
    .map(([bookId, cnt]) => {
      const bk = db.books.find((x) => x.id === bookId);
      const t = bk?.title || 'Book';
      return { title: t.length > 26 ? `${t.slice(0, 26)}…` : t, full_title: t, requests: cnt };
    })
    .sort((a, b) => b.requests - a.requests)
    .slice(0, 6);

  const catMap = new Map();
  for (const bk of db.books) {
    const cur = catMap.get(bk.category) || { category: bk.category, titles: 0, copies: 0 };
    cur.titles += 1;
    cur.copies += db.book_copies.filter((c) => c.book_id === bk.id).length;
    catMap.set(bk.category, cur);
  }
  const category_distribution = Array.from(catMap.values()).sort((a, b) => b.copies - a.copies);

  const countStatus = (s) => db.book_copies.filter((c) => c.status === s).length;
  const inventory_status = [
    { status: 'Available', count: countStatus('AVAILABLE') },
    { status: 'Issued', count: countStatus('ISSUED') },
    { status: 'Reserved', count: countStatus('RESERVED') },
    { status: 'Sold', count: countStatus('SOLD') },
    { status: 'Maintenance', count: countStatus('MAINTENANCE') },
  ];

  const countRes = (s) => db.reservations.filter((r) => r.status === s).length;
  const reservation_statistics = [
    { status: 'Active', count: countRes('ACTIVE') },
    { status: 'Fulfilled', count: countRes('FULFILLED') },
    { status: 'Expired', count: countRes('EXPIRED') },
    { status: 'Cancelled', count: countRes('CANCELLED') },
  ];

  const totalRevenue = db.sales.reduce((sum, s) => sum + Number(s.sale_price || 0), 0);
  const salesByMonth = Object.fromEntries(monthKeys.map((k) => [k, { sales: 0, revenue: 0 }]));
  for (const s of db.sales) {
    const sk = s.sold_at.slice(0, 7);
    if (salesByMonth[sk]) {
      salesByMonth[sk].sales += 1;
      salesByMonth[sk].revenue += Number(s.sale_price || 0);
    }
  }
  const purchase_statistics = {
    pending_requests: db.purchase_requests.filter((p) => p.status === 'PENDING').length,
    approved_sales: db.purchase_requests.filter((p) => p.status === 'APPROVED').length,
    rejected_requests: db.purchase_requests.filter((p) => p.status === 'REJECTED').length,
    total_revenue: Math.round(totalRevenue * 100) / 100,
    monthly_sales: monthKeys.map((mk) => ({
      month: `${monthNames[Number(mk.slice(5)) - 1]} ${mk.slice(2, 4)}`,
      sales: salesByMonth[mk].sales,
      revenue: Math.round(salesByMonth[mk].revenue * 100) / 100,
    })),
  };

  return {
    monthly_borrowing_trends,
    popular_books,
    most_requested_books,
    category_distribution,
    inventory_status,
    reservation_statistics,
    purchase_statistics,
  };
}

function createReservationInternal(db, student, bookCopyId) {
  runMaintenance(db);
  const maxRes = getIntSetting(db, 'max_active_reservations', 3);
  const resHours = getIntSetting(db, 'reservation_hours', 24);

  const activeCount = db.reservations.filter(
    (r) => r.student_id === student.id && r.status === 'ACTIVE'
  ).length;
  if (activeCount >= maxRes) {
    throw makeError(`You have reached the maximum limit of ${maxRes} active reservations.`, 400);
  }

  const copy = db.book_copies.find((c) => c.id === Number(bookCopyId));
  if (!copy) throw makeError('Physical book copy not found.', 404);
  if (copy.status !== 'AVAILABLE') {
    throw makeError(`Copy #${copy.accession_number} is currently ${copy.status} and cannot be reserved.`, 409);
  }

  const activeOffer = db.waiting_list_entries.find(
    (w) => w.offered_copy_id === copy.id && w.status === 'OFFERED'
  );
  if (activeOffer && activeOffer.student_id !== student.id) {
    throw makeError(
      `Copy #${copy.accession_number} is currently held on a waiting-list offer for another student.`,
      409
    );
  }

  copy.status = 'RESERVED';
  const now = Date.now();
  const code = `RES-${new Date(now).getUTCFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const reservation = {
    id: nextId(db.reservations),
    reservation_code: code,
    student_id: student.id,
    book_copy_id: copy.id,
    status: 'ACTIVE',
    reserved_at: new Date(now).toISOString(),
    expires_at: new Date(now + resHours * 3600 * 1000).toISOString(),
    collected_at: null,
    expiring_soon_notified: false,
    created_at: new Date(now).toISOString(),
  };
  db.reservations.push(reservation);

  if (activeOffer && activeOffer.student_id === student.id) {
    activeOffer.status = 'FULFILLED';
  }

  const book = db.books.find((b) => b.id === copy.book_id);
  const stUser = db.users.find((u) => u.id === student.user_id);
  addNotification(
    db,
    student.user_id,
    'Reservation Confirmed',
    `Reservation ${code} confirmed for '${book?.title || 'Book'}' (Copy #${copy.accession_number}). Collect within ${resHours} hours.`,
    'SUCCESS'
  );
  notifyLibrarians(
    db,
    'New Reservation — Pickup Pending',
    `${stUser?.full_name || 'Student'} (${student.usn}) reserved '${book?.title || 'Book'}' (Copy #${copy.accession_number}, ${code}).`,
    'INFO'
  );
  logAudit(db, student.user_id, 'RESERVATION_CREATED', 'reservation', reservation.id, {
    reservation_code: code,
    accession_number: copy.accession_number,
  });
  saveDb();
  return reservation;
}

// --- Main Router ---

export async function mockApiFetch(rawPath, options = {}, token = null) {
  const db = loadDb();
  const method = (options.method || 'GET').toUpperCase();
  const parsedUrl = new URL(rawPath, 'http://librix.local');
  const pathname = parsedUrl.pathname.replace(/\/$/, '') || '/';
  const params = parsedUrl.searchParams;
  const body =
    typeof options.body === 'string'
      ? JSON.parse(options.body || '{}')
      : options.body || {};

  // Health
  if (method === 'GET' && pathname === '/api/health') {
    return { status: 'ok', service: 'LIBRIX Standalone Mock API', environment: 'standalone' };
  }

  // --- AUTH ---
  if (method === 'POST' && pathname === '/api/auth/login') {
    const ident = String(body.identifier || body.email || '').trim();
    const password = String(body.password || '');
    if (!ident || !password) {
      throw makeError('Please enter both your Student ID (or username) and password.', 400);
    }
    const lower = ident.toLowerCase();
    let user = db.users.find(
      (u) => u.username.toLowerCase() === lower || u.email.toLowerCase() === lower
    );
    if (!user) {
      const st = db.students.find(
        (s) => s.usn.toLowerCase() === lower || s.digital_card_id.toLowerCase() === lower
      );
      if (st) user = db.users.find((u) => u.id === st.user_id);
    }
    if (!user) {
      if (!ident.includes('@') && lower !== 'librarian' && lower !== 'admin' && !STUDENT_ID_REGEX.test(ident)) {
        throw makeError('Student ID must be exactly 10 alphanumeric characters (e.g., 1KT25EC052).', 400);
      }
      throw makeError('Invalid Student ID / username or password.', 401);
    }
    if (!user.is_active) {
      throw makeError('This account is inactive. Please contact the library administrator.', 403);
    }
    if (user.password !== password) {
      throw makeError('Incorrect password. Please try again.', 401);
    }
    const accessToken = createMockToken(user, body.remember_me !== false);
    logAudit(db, user.id, 'USER_LOGIN', 'user', user.id, { role: user.role });
    saveDb();
    return { access_token: accessToken, token_type: 'bearer', user: serializeUser(db, user) };
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    const fullName = String(body.full_name || '').trim();
    const usn = String(body.usn || '').trim().toUpperCase();
    const department = String(body.department || '').trim();
    const semester = Number(body.semester);
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const confirmPassword = String(body.confirm_password || '');

    if (!STUDENT_ID_REGEX.test(usn)) {
      throw makeError('Student ID must be exactly 10 alphanumeric characters (e.g., 1KT25EC052).', 422);
    }
    if (password.length < 8) throw makeError('Password must be at least 8 characters.', 422);
    if (password !== confirmPassword) throw makeError('Password and confirm password do not match.', 422);
    if (db.students.some((s) => s.usn.toUpperCase() === usn) || db.users.some((u) => u.username.toUpperCase() === usn)) {
      throw makeError(`A student with Student ID '${usn}' is already registered.`, 409);
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw makeError(`An account with email '${email}' already exists.`, 409);
    }

    const nowIso = new Date().toISOString();
    const newUser = {
      id: nextId(db.users),
      username: usn,
      email,
      password,
      role: 'STUDENT',
      full_name: fullName,
      phone,
      is_active: true,
      created_at: nowIso,
    };
    db.users.push(newUser);

    const cardNum = String(db.students.length + 1).padStart(4, '0');
    const year = new Date().getUTCFullYear();
    const newStudent = {
      id: nextId(db.students),
      user_id: newUser.id,
      usn,
      department,
      semester: Number.isNaN(semester) ? 1 : semester,
      digital_card_id: `LIB-${year}-${cardNum}`,
      qr_verification_token: `LIBRIX-VRF-${usn}${cardNum}`,
      created_at: nowIso,
    };
    db.students.push(newStudent);

    addNotification(
      db,
      newUser.id,
      'Welcome to LIBRIX!',
      `Your Digital Library Card (${newStudent.digital_card_id}) is now active.`,
      'SUCCESS'
    );
    logAudit(db, newUser.id, 'STUDENT_REGISTERED', 'student', newStudent.id, { usn });
    saveDb();
    return {
      access_token: createMockToken(newUser, true),
      token_type: 'bearer',
      user: serializeUser(db, newUser),
    };
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const user = requireAuth(db, token);
    return serializeUser(db, user);
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    return { message: 'Logged out successfully.' };
  }

  if (method === 'POST' && pathname === '/api/auth/change-password') {
    const user = requireAuth(db, token);
    if (user.password !== body.current_password) {
      throw makeError('Current password is incorrect.', 400);
    }
    if (!body.new_password || body.new_password.length < 8) {
      throw makeError('New password must be at least 8 characters.', 422);
    }
    if (body.new_password !== body.confirm_password) {
      throw makeError('New password and confirm password do not match.', 422);
    }
    user.password = body.new_password;
    logAudit(db, user.id, 'PASSWORD_CHANGED', 'user', user.id);
    saveDb();
    return { message: 'Password updated successfully.' };
  }

  // --- BOOKS & COPIES ---
  if (method === 'GET' && pathname === '/api/books/categories') {
    return Array.from(new Set(db.books.map((b) => b.category))).sort();
  }

  if (method === 'GET' && pathname === '/api/books') {
    runMaintenance(db);
    let list = db.books.map((b) => serializeBook(db, b));
    const q = (params.get('q') || '').trim().replace(/^#/, '').toLowerCase();
    const title = (params.get('title') || '').trim().toLowerCase();
    const author = (params.get('author') || '').trim().toLowerCase();
    const isbn = (params.get('isbn') || '').trim().toLowerCase();
    const category = (params.get('category') || '').trim().toLowerCase();
    const acc = (params.get('accession_number') || '').trim().replace(/^#/, '').toLowerCase();
    const availableOnly = params.get('available_only') === 'true';
    const sort = params.get('sort') || 'recent';
    const limit = Math.min(200, Math.max(1, Number(params.get('limit') || 100)));

    if (q) {
      list = list.filter(
        (b) =>
          b.title.toLowerCase().includes(q) ||
          b.author.toLowerCase().includes(q) ||
          b.isbn.toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          b.publisher.toLowerCase().includes(q) ||
          b.copies.some((c) => c.accession_number.toLowerCase().includes(q))
      );
    }
    if (title) list = list.filter((b) => b.title.toLowerCase().includes(title));
    if (author) list = list.filter((b) => b.author.toLowerCase().includes(author));
    if (isbn) list = list.filter((b) => b.isbn.toLowerCase().includes(isbn));
    if (category && category !== 'all') {
      list = list.filter((b) => b.category.toLowerCase() === category);
    }
    if (acc) {
      list = list.filter((b) => b.copies.some((c) => c.accession_number.toLowerCase().includes(acc)));
    }
    if (availableOnly) list = list.filter((b) => b.available_copies > 0);

    if (sort === 'title_asc') list.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'title_desc') list.sort((a, b) => b.title.localeCompare(a.title));
    else if (sort === 'author_asc') list.sort((a, b) => a.author.localeCompare(b.author));
    else if (sort === 'available_desc') {
      list.sort((a, b) => b.available_copies - a.available_copies || a.title.localeCompare(b.title));
    } else {
      list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id);
    }
    return list.slice(0, limit);
  }

  let m;
  if (method === 'GET' && (m = pathname.match(/^\/api\/books\/(\d+)$/))) {
    runMaintenance(db);
    const book = db.books.find((b) => b.id === Number(m[1]));
    if (!book) throw makeError('Book not found.', 404);
    return serializeBook(db, book);
  }

  if (method === 'POST' && pathname === '/api/books') {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const isbn = String(body.isbn || '').trim();
    if (db.books.some((b) => b.isbn === isbn)) {
      throw makeError(`A book with ISBN '${isbn}' already exists.`, 409);
    }
    const newBook = {
      id: nextId(db.books),
      title: String(body.title || '').trim(),
      author: String(body.author || '').trim(),
      isbn,
      publisher: String(body.publisher || '').trim(),
      edition: String(body.edition || '1st Edition').trim(),
      category: String(body.category || 'General Knowledge').trim(),
      cover_url: body.cover_url || null,
      description: body.description || null,
      eligible_for_sale: Boolean(body.eligible_for_sale),
      sale_price: body.eligible_for_sale && body.sale_price !== null && body.sale_price !== '' ? Number(body.sale_price) : null,
      created_at: new Date().toISOString(),
    };
    db.books.push(newBook);
    logAudit(db, actor.id, 'BOOK_CREATED', 'book', newBook.id, { title: newBook.title, isbn });
    saveDb();
    return serializeBook(db, newBook);
  }

  if (method === 'PUT' && (m = pathname.match(/^\/api\/books\/(\d+)$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const book = db.books.find((b) => b.id === Number(m[1]));
    if (!book) throw makeError('Book not found.', 404);
    if (body.isbn && body.isbn !== book.isbn && db.books.some((b) => b.isbn === body.isbn && b.id !== book.id)) {
      throw makeError('Another book already uses this ISBN.', 409);
    }
    const fields = ['title', 'author', 'isbn', 'publisher', 'edition', 'category', 'cover_url', 'description', 'eligible_for_sale', 'sale_price'];
    fields.forEach((f) => {
      if (body[f] !== undefined) book[f] = body[f];
    });
    logAudit(db, actor.id, 'BOOK_UPDATED', 'book', book.id, { title: book.title });
    saveDb();
    return serializeBook(db, book);
  }

  if (method === 'DELETE' && (m = pathname.match(/^\/api\/books\/(\d+)$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const bookId = Number(m[1]);
    const idx = db.books.findIndex((b) => b.id === bookId);
    if (idx === -1) throw makeError('Book not found.', 404);
    const locked = db.book_copies.some(
      (c) => c.book_id === bookId && ['RESERVED', 'ISSUED', 'SOLD'].includes(c.status)
    );
    if (locked) {
      throw makeError('Cannot delete book with reserved, issued, or sold physical copies.', 400);
    }
    const title = db.books[idx].title;
    db.books.splice(idx, 1);
    db.book_copies = db.book_copies.filter((c) => c.book_id !== bookId);
    logAudit(db, actor.id, 'BOOK_DELETED', 'book', bookId, { title });
    saveDb();
    return { message: `Book '${title}' deleted successfully.` };
  }

  // Physical copies
  if (method === 'GET' && pathname === '/api/copies') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const q = (params.get('q') || '').trim().replace(/^#/, '').toLowerCase();
    const stFilter = params.get('status') || '';
    const bookId = params.get('book_id') ? Number(params.get('book_id')) : null;
    let copies = db.book_copies.map((c) => {
      const bk = db.books.find((b) => b.id === c.book_id);
      return {
        ...c,
        book_title: bk?.title || 'Book',
        book_author: bk?.author || '',
        book_isbn: bk?.isbn || '',
        book_category: bk?.category || '',
      };
    });
    if (bookId) copies = copies.filter((c) => c.book_id === bookId);
    if (stFilter) copies = copies.filter((c) => c.status === stFilter);
    if (q) {
      copies = copies.filter(
        (c) =>
          c.accession_number.toLowerCase().includes(q) ||
          c.book_title.toLowerCase().includes(q) ||
          c.book_author.toLowerCase().includes(q) ||
          c.book_isbn.toLowerCase().includes(q) ||
          c.shelf_location.toLowerCase().includes(q)
      );
    }
    copies.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return copies;
  }

  if (method === 'POST' && pathname === '/api/copies') {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const book = db.books.find((b) => b.id === Number(body.book_id));
    if (!book) throw makeError('Parent book title not found.', 404);
    const acc = String(body.accession_number || '').trim().replace(/^#/, '').toUpperCase();
    if (!acc) throw makeError('Accession number is required.', 422);
    if (db.book_copies.some((c) => c.accession_number === acc)) {
      throw makeError(`Accession number '#${acc}' already exists.`, 409);
    }
    const cond = String(body.condition || 'GOOD').trim().toUpperCase().replace(/\s+/g, '_');
    const cleanCond = ALLOWED_CONDITIONS.has(cond) ? cond : 'GOOD';
    const building = String(body.building || 'Main Library').trim();
    const floor = String(body.floor || '1').trim();
    const block = String(body.block || 'A').trim();
    const rack = String(body.rack || '01').trim();
    const shelf = String(body.shelf || '01').trim();
    const shelfLocation =
      body.shelf_location && String(body.shelf_location).trim()
        ? String(body.shelf_location).trim()
        : formatShelfLocation(building, floor, block, rack, shelf);
    const copyStatus = cleanCond === 'MAINTENANCE' ? 'MAINTENANCE' : body.status || 'AVAILABLE';
    const copy = {
      id: nextId(db.book_copies),
      book_id: book.id,
      accession_number: acc,
      status: copyStatus,
      building,
      floor,
      block,
      rack,
      shelf,
      shelf_location: shelfLocation,
      condition: cleanCond,
      eligible_for_sale: Boolean(body.eligible_for_sale || book.eligible_for_sale),
      sale_price: body.sale_price !== undefined && body.sale_price !== null ? Number(body.sale_price) : book.sale_price,
      created_at: new Date().toISOString(),
    };
    db.book_copies.push(copy);
    recordConditionChange(db, copy.id, null, copy.condition, actor.id, 'Initial intake condition recorded.');
    if (copy.status === 'AVAILABLE') offerCopyToNextWaitlisted(db, copy);
    logAudit(db, actor.id, 'BOOK_COPY_CREATED', 'book_copy', copy.id, { accession_number: acc });
    saveDb();
    return { ...copy };
  }

  if (method === 'PUT' && (m = pathname.match(/^\/api\/copies\/(\d+)$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const copy = db.book_copies.find((c) => c.id === Number(m[1]));
    if (!copy) throw makeError('Physical copy not found.', 404);
    if (copy.status === 'SOLD') throw makeError('Sold physical copies cannot be modified.', 400);

    const prevCond = copy.condition;
    const prevStatus = copy.status;
    if (body.status !== undefined && body.status !== null) {
      if (['RESERVED', 'ISSUED'].includes(copy.status)) {
        throw makeError('Cannot manually change status of a RESERVED or ISSUED copy.', 400);
      }
      if (!['AVAILABLE', 'MAINTENANCE'].includes(body.status)) {
        throw makeError('Manual copy status changes are restricted to AVAILABLE and MAINTENANCE.', 400);
      }
      copy.status = body.status;
    }
    ['building', 'floor', 'block', 'rack', 'shelf', 'eligible_for_sale', 'sale_price'].forEach((k) => {
      if (body[k] !== undefined) copy[k] = body[k];
    });
    if (body.shelf_location !== undefined) {
      copy.shelf_location = body.shelf_location;
    } else if (['building', 'floor', 'block', 'rack', 'shelf'].some((k) => body[k] !== undefined)) {
      copy.shelf_location = formatShelfLocation(copy.building, copy.floor, copy.block, copy.rack, copy.shelf);
    }
    if (body.condition !== undefined) {
      const cleanCond = String(body.condition).trim().toUpperCase().replace(/\s+/g, '_');
      if (!ALLOWED_CONDITIONS.has(cleanCond)) {
        throw makeError('Invalid condition value.', 422);
      }
      copy.condition = cleanCond;
      if (cleanCond === 'MAINTENANCE' && copy.status === 'AVAILABLE') {
        copy.status = 'MAINTENANCE';
      }
      if (cleanCond !== prevCond || body.condition_notes) {
        recordConditionChange(
          db,
          copy.id,
          prevCond,
          cleanCond,
          actor.id,
          body.condition_notes || `Condition updated from ${prevCond} to ${cleanCond}.`
        );
      }
    }
    if (prevStatus === 'MAINTENANCE' && copy.status === 'AVAILABLE') {
      offerCopyToNextWaitlisted(db, copy);
    }
    logAudit(db, actor.id, 'BOOK_COPY_UPDATED', 'book_copy', copy.id, { status: copy.status, condition: copy.condition });
    saveDb();
    return { ...copy };
  }

  if (method === 'DELETE' && (m = pathname.match(/^\/api\/copies\/(\d+)$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const idx = db.book_copies.findIndex((c) => c.id === Number(m[1]));
    if (idx === -1) throw makeError('Physical copy not found.', 404);
    const copy = db.book_copies[idx];
    if (!['AVAILABLE', 'MAINTENANCE'].includes(copy.status)) {
      throw makeError(`Cannot delete a physical copy with status ${copy.status}.`, 400);
    }
    db.book_copies.splice(idx, 1);
    logAudit(db, actor.id, 'BOOK_COPY_DELETED', 'book_copy', copy.id, { accession_number: copy.accession_number });
    saveDb();
    return { message: `Physical copy #${copy.accession_number} removed.` };
  }

  if (method === 'GET' && (m = pathname.match(/^\/api\/copies\/(\d+)\/condition-history$/))) {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const copy = db.book_copies.find((c) => c.id === Number(m[1]));
    if (!copy) throw makeError('Physical copy not found.', 404);
    return db.condition_history
      .filter((h) => h.book_copy_id === copy.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id)
      .map((h) => {
        const recBy = h.recorded_by_id ? db.users.find((u) => u.id === h.recorded_by_id) : null;
        return {
          ...h,
          accession_number: copy.accession_number,
          recorded_by_name: recBy?.full_name || 'System',
        };
      });
  }

  // --- RESERVATIONS ---
  if (method === 'GET' && pathname === '/api/reservations/my') {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    return db.reservations
      .filter((r) => r.student_id === student.id)
      .sort((a, b) => new Date(b.reserved_at) - new Date(a.reserved_at))
      .map((r) => serializeReservation(db, r));
  }

  if (method === 'GET' && pathname === '/api/reservations') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const stFilter = params.get('status') || '';
    const q = (params.get('q') || '').trim().replace(/^#/, '').toLowerCase();
    let list = db.reservations
      .map((r) => serializeReservation(db, r))
      .sort((a, b) => new Date(b.reserved_at) - new Date(a.reserved_at));
    if (stFilter) list = list.filter((r) => r.status === stFilter);
    if (q) {
      list = list.filter(
        (r) =>
          r.reservation_code.toLowerCase().includes(q) ||
          r.student_name.toLowerCase().includes(q) ||
          r.student_usn.toLowerCase().includes(q) ||
          r.student_card_id.toLowerCase().includes(q) ||
          r.accession_number.toLowerCase().includes(q) ||
          r.book_title.toLowerCase().includes(q)
      );
    }
    return list;
  }

  if (method === 'POST' && pathname === '/api/reservations') {
    const { student } = requireStudent(db, token);
    const res = createReservationInternal(db, student, body.book_copy_id);
    return serializeReservation(db, res);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/reservations\/(\d+)\/cancel$/))) {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    const res = db.reservations.find((r) => r.id === Number(m[1]) && r.student_id === student.id);
    if (!res) throw makeError('Reservation not found.', 404);
    if (res.status !== 'ACTIVE') throw makeError(`Cannot cancel reservation with status ${res.status}.`, 400);
    res.status = 'CANCELLED';
    const copy = db.book_copies.find((c) => c.id === res.book_copy_id);
    if (copy && copy.status === 'RESERVED') {
      copy.status = 'AVAILABLE';
      offerCopyToNextWaitlisted(db, copy);
    }
    logAudit(db, student.user_id, 'RESERVATION_CANCELLED', 'reservation', res.id, { code: res.reservation_code });
    saveDb();
    return serializeReservation(db, res);
  }

  if (method === 'POST' && pathname === '/api/reservations/expire-sweep') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const released_count = releaseExpiredReservations(db);
    return { released_count };
  }

  // --- BORROWS & RETURNS & TRANSACTIONS ---
  if (method === 'POST' && pathname === '/api/borrows/confirm-pickup') {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const res = db.reservations.find((r) => r.id === Number(body.reservation_id));
    if (!res) throw makeError('Reservation not found.', 404);
    if (res.status !== 'ACTIVE') {
      throw makeError(`Reservation cannot be collected because its status is ${res.status}.`, 400);
    }
    const copy = db.book_copies.find((c) => c.id === res.book_copy_id);
    if (!copy || copy.status !== 'RESERVED') {
      throw makeError('Physical copy is no longer reserved for pickup.', 409);
    }
    if (body.accession_number) {
      const cleanAcc = String(body.accession_number).trim().replace(/^#/, '').toUpperCase();
      if (cleanAcc && cleanAcc !== copy.accession_number) {
        throw makeError(
          `Accession mismatch: expected #${copy.accession_number}, received #${cleanAcc}.`,
          400
        );
      }
    }
    const borrowDays = getIntSetting(db, 'borrow_days', 14);
    const now = Date.now();
    res.status = 'FULFILLED';
    res.collected_at = new Date(now).toISOString();
    copy.status = 'ISSUED';

    const borrow = {
      id: nextId(db.borrow_records),
      student_id: res.student_id,
      book_copy_id: copy.id,
      reservation_id: res.id,
      issued_by_id: actor.id,
      returned_by_id: null,
      issued_at: new Date(now).toISOString(),
      due_date: new Date(now + borrowDays * 86400 * 1000).toISOString(),
      returned_at: null,
      status: 'ISSUED',
      renewal_count: 0,
      reminder_3d_sent: false,
      reminder_due_sent: false,
      reminder_overdue_sent: false,
    };
    db.borrow_records.push(borrow);

    const st = db.students.find((s) => s.id === res.student_id);
    const book = db.books.find((b) => b.id === copy.book_id);
    if (st) {
      addNotification(
        db,
        st.user_id,
        'Book Issued',
        `'${book?.title || 'Book'}' (Copy #${copy.accession_number}) has been issued. Due in ${borrowDays} days.`,
        'SUCCESS'
      );
    }
    logAudit(db, actor.id, 'PICKUP_CONFIRMED', 'borrow_record', borrow.id, {
      reservation_code: res.reservation_code,
      accession_number: copy.accession_number,
    });
    saveDb();
    return serializeBorrow(db, borrow);
  }

  if (method === 'POST' && pathname === '/api/borrows/direct-issue') {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const st = db.students.find((s) => s.id === Number(body.student_id));
    if (!st) throw makeError('Student not found.', 404);
    const copy = db.book_copies.find((c) => c.id === Number(body.book_copy_id));
    if (!copy) throw makeError('Physical copy not found.', 404);
    if (copy.status !== 'AVAILABLE') {
      throw makeError(`Copy #${copy.accession_number} is currently ${copy.status}.`, 409);
    }
    const maxBorrows = getIntSetting(db, 'max_active_borrows', 5);
    const activeBorrows = db.borrow_records.filter(
      (b) => b.student_id === st.id && (b.status === 'ISSUED' || b.status === 'OVERDUE')
    ).length;
    if (activeBorrows >= maxBorrows) {
      throw makeError(`Student has reached the maximum limit of ${maxBorrows} borrowed books.`, 400);
    }
    const borrowDays = getIntSetting(db, 'borrow_days', 14);
    const now = Date.now();
    copy.status = 'ISSUED';
    const borrow = {
      id: nextId(db.borrow_records),
      student_id: st.id,
      book_copy_id: copy.id,
      reservation_id: null,
      issued_by_id: actor.id,
      returned_by_id: null,
      issued_at: new Date(now).toISOString(),
      due_date: new Date(now + borrowDays * 86400 * 1000).toISOString(),
      returned_at: null,
      status: 'ISSUED',
      renewal_count: 0,
      reminder_3d_sent: false,
      reminder_due_sent: false,
      reminder_overdue_sent: false,
    };
    db.borrow_records.push(borrow);
    const book = db.books.find((b) => b.id === copy.book_id);
    addNotification(
      db,
      st.user_id,
      'Book Issued',
      `'${book?.title || 'Book'}' (Copy #${copy.accession_number}) was issued directly at the desk for ${borrowDays} days.`,
      'SUCCESS'
    );
    logAudit(db, actor.id, 'BOOK_ISSUED_DIRECT', 'borrow_record', borrow.id, { accession_number: copy.accession_number });
    saveDb();
    return serializeBorrow(db, borrow);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/borrows\/(\d+)\/return$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const borrow = db.borrow_records.find((b) => b.id === Number(m[1]));
    if (!borrow) throw makeError('Borrow record not found.', 404);
    if (!['ISSUED', 'OVERDUE'].includes(borrow.status)) {
      throw makeError(`This borrow record is already closed (${borrow.status}).`, 400);
    }
    const nowIso = new Date().toISOString();
    borrow.status = 'RETURNED';
    borrow.returned_at = nowIso;
    borrow.returned_by_id = actor.id;

    const copy = db.book_copies.find((c) => c.id === borrow.book_copy_id);
    if (copy) {
      const prevCond = copy.condition;
      if (body.condition) {
        const cleanCond = String(body.condition).trim().toUpperCase().replace(/\s+/g, '_');
        if (ALLOWED_CONDITIONS.has(cleanCond)) {
          copy.condition = cleanCond;
          if (cleanCond !== prevCond || body.condition_notes) {
            recordConditionChange(
              db,
              copy.id,
              prevCond,
              cleanCond,
              actor.id,
              body.condition_notes || 'Recorded during physical return inspection.'
            );
          }
        }
      }
      copy.status = copy.condition === 'MAINTENANCE' ? 'MAINTENANCE' : 'AVAILABLE';
    }

    db.purchase_requests
      .filter((p) => p.borrow_record_id === borrow.id && p.status === 'PENDING')
      .forEach((p) => {
        p.status = 'CANCELLED';
        p.librarian_note = 'Automatically cancelled because the book was returned.';
      });
    db.renewal_requests
      .filter((r) => r.borrow_record_id === borrow.id && r.status === 'PENDING')
      .forEach((r) => {
        r.status = 'CANCELLED';
        r.librarian_note = 'Automatically cancelled because the book was returned.';
      });

    if (copy && copy.status === 'AVAILABLE') {
      offerCopyToNextWaitlisted(db, copy);
    }

    const st = db.students.find((s) => s.id === borrow.student_id);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    if (st) {
      addNotification(
        db,
        st.user_id,
        'Book Returned',
        `Your physical return of '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) has been confirmed.`,
        'SUCCESS'
      );
    }
    logAudit(db, actor.id, 'BOOK_RETURNED', 'borrow_record', borrow.id, {
      accession_number: copy?.accession_number,
    });
    saveDb();
    return serializeBorrow(db, borrow);
  }

  if (method === 'GET' && pathname === '/api/borrows/my') {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    const activeOnly = params.get('active_only') === 'true';
    let rows = db.borrow_records.filter((b) => b.student_id === student.id);
    if (activeOnly) rows = rows.filter((b) => b.status === 'ISSUED' || b.status === 'OVERDUE');
    return rows
      .sort((a, b) => new Date(b.issued_at) - new Date(a.issued_at))
      .map((b) => serializeBorrow(db, b));
  }

  if (method === 'GET' && pathname === '/api/borrows/transactions') {
    const user = requireAuth(db, token);
    runMaintenance(db);
    let studentFilterId = null;
    if (user.role === 'STUDENT') {
      const st = db.students.find((s) => s.user_id === user.id);
      if (!st) return [];
      studentFilterId = st.id;
    }
    const events = [];
    db.borrow_records
      .filter((b) => !studentFilterId || b.student_id === studentFilterId)
      .forEach((b) => {
        const sb = serializeBorrow(db, b);
        events.push({
          id: `issue-${b.id}`,
          type: 'ISSUED',
          timestamp: b.issued_at,
          book_title: sb.book_title,
          accession_number: sb.accession_number,
          student_name: sb.student_name,
          student_card_id: sb.student_card_id,
          actor: sb.issued_by_name,
          details: `Due ${b.due_date.slice(0, 10)}`,
          status: sb.status,
        });
        if (b.returned_at && b.status === 'RETURNED') {
          events.push({
            id: `return-${b.id}`,
            type: 'RETURNED',
            timestamp: b.returned_at,
            book_title: sb.book_title,
            accession_number: sb.accession_number,
            student_name: sb.student_name,
            student_card_id: sb.student_card_id,
            actor: sb.returned_by_name || 'Librarian',
            details: 'Physical copy returned to inventory',
            status: 'RETURNED',
          });
        }
      });

    db.reservations
      .filter((r) => !studentFilterId || r.student_id === studentFilterId)
      .forEach((r) => {
        const sr = serializeReservation(db, r);
        events.push({
          id: `res-${r.id}`,
          type: 'RESERVATION',
          timestamp: r.reserved_at,
          book_title: sr.book_title,
          accession_number: sr.accession_number,
          student_name: sr.student_name,
          student_card_id: sr.student_card_id,
          actor: sr.student_name,
          details: `24-hour reservation (${r.status})`,
          status: r.status,
        });
      });

    db.sales
      .filter((s) => !studentFilterId || s.student_id === studentFilterId)
      .forEach((s) => {
        const ss = serializeSale(db, s);
        events.push({
          id: `sale-${s.id}`,
          type: 'SALE',
          timestamp: s.sold_at,
          book_title: ss.book_title,
          accession_number: ss.accession_number,
          student_name: ss.student_name,
          student_card_id: ss.student_card_id,
          actor: ss.processed_by_name,
          details: `Purchased for ₹${s.sale_price} (Ref: ${s.payment_reference})`,
          status: 'SOLD',
        });
      });

    const eventType = (params.get('event_type') || '').toUpperCase();
    const q = (params.get('q') || '').trim().replace(/^#/, '').toLowerCase();
    let filtered = events;
    if (eventType && eventType !== 'ALL') filtered = filtered.filter((e) => e.type === eventType);
    if (q) {
      filtered = filtered.filter(
        (e) =>
          e.book_title.toLowerCase().includes(q) ||
          e.accession_number.toLowerCase().includes(q) ||
          e.student_name.toLowerCase().includes(q) ||
          e.student_card_id.toLowerCase().includes(q) ||
          e.details.toLowerCase().includes(q)
      );
    }
    return filtered.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  }

  if (method === 'GET' && pathname === '/api/borrows') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const stFilter = params.get('status') || '';
    const activeOnly = params.get('active_only') === 'true';
    const overdueOnly = params.get('overdue_only') === 'true';
    const q = (params.get('q') || '').trim().replace(/^#/, '').toLowerCase();
    let list = db.borrow_records
      .map((b) => serializeBorrow(db, b))
      .sort((a, b) => new Date(b.issued_at) - new Date(a.issued_at));
    if (stFilter) list = list.filter((b) => b.status === stFilter);
    if (activeOnly) list = list.filter((b) => b.status === 'ISSUED' || b.status === 'OVERDUE');
    if (overdueOnly) list = list.filter((b) => b.is_overdue || b.status === 'OVERDUE');
    if (q) {
      list = list.filter(
        (b) =>
          b.student_card_id.toLowerCase().includes(q) ||
          b.student_usn.toLowerCase().includes(q) ||
          b.student_name.toLowerCase().includes(q) ||
          b.accession_number.toLowerCase().includes(q) ||
          b.book_title.toLowerCase().includes(q)
      );
    }
    return list;
  }

  // --- PURCHASES & SALES ---
  if (method === 'POST' && pathname === '/api/purchases/request') {
    const { student } = requireStudent(db, token);
    const borrow = db.borrow_records.find(
      (b) => b.id === Number(body.borrow_record_id) && b.student_id === student.id
    );
    if (!borrow) throw makeError('Borrow record not found.', 404);
    if (!['ISSUED', 'OVERDUE'].includes(borrow.status)) {
      throw makeError('Only currently borrowed books can be requested for purchase.', 400);
    }
    const copy = db.book_copies.find((c) => c.id === borrow.book_copy_id);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    if (!copy || !book || (!copy.eligible_for_sale && !book.eligible_for_sale)) {
      throw makeError('This physical book copy is not marked eligible for purchase.', 400);
    }
    const price = copy.sale_price ?? book.sale_price;
    if (!price || Number(price) <= 0) {
      throw makeError('Sale price is not configured for this copy.', 400);
    }
    if (db.purchase_requests.some((p) => p.borrow_record_id === borrow.id && p.status === 'PENDING')) {
      throw makeError('You already have a pending purchase request for this borrowed copy.', 409);
    }
    const pr = {
      id: nextId(db.purchase_requests),
      borrow_record_id: borrow.id,
      student_id: student.id,
      book_copy_id: copy.id,
      status: 'PENDING',
      requested_price: Number(price),
      student_note: body.student_note || null,
      reviewed_by_id: null,
      reviewed_at: null,
      librarian_note: null,
      created_at: new Date().toISOString(),
    };
    db.purchase_requests.push(pr);
    const stUser = db.users.find((u) => u.id === student.user_id);
    addNotification(
      db,
      student.user_id,
      'Purchase Request Updated',
      `Your purchase request for '${book.title}' (Copy #${copy.accession_number}) at ₹${Number(price).toFixed(2)} has been submitted.`,
      'INFO'
    );
    notifyLibrarians(
      db,
      'New Purchase Request',
      `${stUser?.full_name || 'Student'} (${student.usn}) requested to purchase '${book.title}' (Copy #${copy.accession_number}).`,
      'INFO'
    );
    logAudit(db, student.user_id, 'PURCHASE_REQUEST_CREATED', 'purchase_request', pr.id, { price });
    saveDb();
    return serializePurchaseRequest(db, pr);
  }

  if (method === 'GET' && pathname === '/api/purchases/my') {
    const { student } = requireStudent(db, token);
    return db.purchase_requests
      .filter((p) => p.student_id === student.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((p) => serializePurchaseRequest(db, p));
  }

  if (method === 'GET' && pathname === '/api/purchases/requests') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const stFilter = params.get('status') || '';
    let list = db.purchase_requests
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((p) => serializePurchaseRequest(db, p));
    if (stFilter) list = list.filter((p) => p.status === stFilter);
    return list;
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/purchases\/requests\/(\d+)\/review$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const pr = db.purchase_requests.find((p) => p.id === Number(m[1]));
    if (!pr) throw makeError('Purchase request not found.', 404);
    if (pr.status !== 'PENDING') throw makeError(`Purchase request already processed (${pr.status}).`, 400);
    const nowIso = new Date().toISOString();
    const copy = db.book_copies.find((c) => c.id === pr.book_copy_id);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    const st = db.students.find((s) => s.id === pr.student_id);

    if (!body.approve) {
      pr.status = 'REJECTED';
      pr.reviewed_by_id = actor.id;
      pr.reviewed_at = nowIso;
      pr.librarian_note = body.librarian_note || 'Purchase request declined by librarian.';
      if (st) {
        addNotification(
          db,
          st.user_id,
          'Purchase Request Updated',
          `Your purchase request for '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}) was declined.`,
          'WARNING'
        );
      }
      logAudit(db, actor.id, 'PURCHASE_REQUEST_REJECTED', 'purchase_request', pr.id);
      saveDb();
      return serializePurchaseRequest(db, pr);
    }

    const payRef = String(body.payment_reference || '').trim();
    if (!payRef) {
      throw makeError('Manual payment reference / receipt number is required to confirm a book sale.', 400);
    }
    const borrow = db.borrow_records.find((b) => b.id === pr.borrow_record_id);
    if (!borrow || !['ISSUED', 'OVERDUE'].includes(borrow.status)) {
      throw makeError('Associated borrow record is no longer active.', 400);
    }
    if (db.reservations.some((r) => r.book_copy_id === pr.book_copy_id && r.status === 'ACTIVE')) {
      throw makeError('Cannot complete sale while a conflicting active reservation exists.', 409);
    }

    pr.status = 'APPROVED';
    pr.reviewed_by_id = actor.id;
    pr.reviewed_at = nowIso;
    pr.librarian_note = body.librarian_note || 'Manual payment confirmed and sale completed.';
    borrow.status = 'PURCHASED';
    borrow.returned_at = nowIso;
    borrow.returned_by_id = actor.id;
    if (copy) copy.status = 'SOLD';

    db.renewal_requests
      .filter((r) => r.borrow_record_id === borrow.id && r.status === 'PENDING')
      .forEach((r) => {
        r.status = 'CANCELLED';
        r.librarian_note = 'Automatically cancelled because the book was purchased.';
      });

    const sale = {
      id: nextId(db.sales),
      purchase_request_id: pr.id,
      student_id: pr.student_id,
      book_copy_id: pr.book_copy_id,
      processed_by_id: actor.id,
      sale_price: pr.requested_price,
      payment_reference: payRef,
      sold_at: nowIso,
    };
    db.sales.push(sale);
    if (st) {
      addNotification(
        db,
        st.user_id,
        'Purchase Confirmed',
        `Payment confirmed (Ref: ${payRef}). You now permanently own '${book?.title || 'Book'}' (Copy #${copy?.accession_number || ''}).`,
        'SUCCESS'
      );
    }
    logAudit(db, actor.id, 'BOOK_SALE_COMPLETED', 'sale', sale.id, {
      accession_number: copy?.accession_number,
      payment_reference: payRef,
    });
    saveDb();
    return serializePurchaseRequest(db, pr);
  }

  if (method === 'GET' && pathname === '/api/purchases/sales') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    return db.sales
      .slice()
      .sort((a, b) => new Date(b.sold_at) - new Date(a.sold_at))
      .map((s) => serializeSale(db, s));
  }

  // --- SMART WAITING LIST ---
  if (method === 'GET' && pathname === '/api/waitlist/my') {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    return db.waiting_list_entries
      .filter((w) => w.student_id === student.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((w) => serializeWaitlist(db, w));
  }

  if (method === 'GET' && pathname === '/api/waitlist') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const stFilter = params.get('status') || '';
    const bookId = params.get('book_id') ? Number(params.get('book_id')) : null;
    let list = db.waiting_list_entries
      .slice()
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    if (stFilter) list = list.filter((w) => w.status === stFilter);
    if (bookId) list = list.filter((w) => w.book_id === bookId);
    return list.map((w) => serializeWaitlist(db, w));
  }

  if (method === 'POST' && pathname === '/api/waitlist') {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    const bookId = Number(body.book_id);
    const book = db.books.find((b) => b.id === bookId);
    if (!book) throw makeError('Book not found.', 404);

    const offeredCopyIds = new Set(
      db.waiting_list_entries
        .filter((w) => w.book_id === bookId && w.status === 'OFFERED' && w.offered_copy_id)
        .map((w) => w.offered_copy_id)
    );
    const hasAvail = db.book_copies.some(
      (c) => c.book_id === bookId && c.status === 'AVAILABLE' && !offeredCopyIds.has(c.id)
    );
    if (hasAvail) {
      throw makeError('Copies of this book are currently available. Please reserve an available copy directly.', 400);
    }
    if (
      db.waiting_list_entries.some(
        (w) => w.book_id === bookId && w.student_id === student.id && (w.status === 'WAITING' || w.status === 'OFFERED')
      )
    ) {
      throw makeError('You are already on the waiting list for this book.', 409);
    }
    const copyIdsForBook = new Set(db.book_copies.filter((c) => c.book_id === bookId).map((c) => c.id));
    if (
      db.borrow_records.some(
        (b) => b.student_id === student.id && copyIdsForBook.has(b.book_copy_id) && ['ISSUED', 'OVERDUE'].includes(b.status)
      )
    ) {
      throw makeError('You currently have a copy of this book borrowed.', 400);
    }
    if (
      db.reservations.some(
        (r) => r.student_id === student.id && copyIdsForBook.has(r.book_copy_id) && r.status === 'ACTIVE'
      )
    ) {
      throw makeError('You already have an active reservation for this book.', 400);
    }

    const entry = {
      id: nextId(db.waiting_list_entries),
      book_id: bookId,
      student_id: student.id,
      status: 'WAITING',
      offered_copy_id: null,
      offered_at: null,
      offer_expires_at: null,
      created_at: new Date().toISOString(),
    };
    db.waiting_list_entries.push(entry);
    const pos = computeQueuePosition(db, entry);
    addNotification(
      db,
      student.user_id,
      'Joined Waiting List',
      `You are #${pos} on the waiting list for '${book.title}'.`,
      'INFO'
    );
    logAudit(db, student.user_id, 'WAITLIST_JOINED', 'waiting_list_entry', entry.id, { book_id: bookId, pos });
    saveDb();
    return serializeWaitlist(db, entry);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/waitlist\/(\d+)\/claim$/))) {
    const { student } = requireStudent(db, token);
    runMaintenance(db);
    const entry = db.waiting_list_entries.find(
      (w) => w.id === Number(m[1]) && w.student_id === student.id
    );
    if (!entry) throw makeError('Waiting-list entry not found.', 404);
    if (entry.status !== 'OFFERED' || !entry.offered_copy_id) {
      throw makeError('No active copy offer is currently assigned to this waiting-list entry.', 400);
    }
    const res = createReservationInternal(db, student, entry.offered_copy_id);
    return serializeReservation(db, res);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/waitlist\/(\d+)\/cancel$/))) {
    const actor = requireAuth(db, token, ['STUDENT', 'LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    let studentOnlyId = null;
    if (actor.role === 'STUDENT') {
      const st = db.students.find((s) => s.user_id === actor.id);
      if (!st) throw makeError('Student profile not found.', 404);
      studentOnlyId = st.id;
    }
    const entry = db.waiting_list_entries.find(
      (w) => w.id === Number(m[1]) && (studentOnlyId === null || w.student_id === studentOnlyId)
    );
    if (!entry) throw makeError('Waiting-list entry not found.', 404);
    if (!['WAITING', 'OFFERED'].includes(entry.status)) {
      throw makeError(`Cannot cancel entry with status ${entry.status}.`, 400);
    }
    const freedCopy =
      entry.status === 'OFFERED' && entry.offered_copy_id
        ? db.book_copies.find((c) => c.id === entry.offered_copy_id)
        : null;
    entry.status = 'CANCELLED';
    entry.offered_copy_id = null;
    if (freedCopy && freedCopy.status === 'AVAILABLE') {
      offerCopyToNextWaitlisted(db, freedCopy);
    }
    logAudit(db, actor.id, 'WAITLIST_CANCELLED', 'waiting_list_entry', entry.id);
    saveDb();
    return serializeWaitlist(db, entry);
  }

  if (method === 'POST' && pathname === '/api/waitlist/expire-sweep') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    return { expired_offers: expireWaitingListOffers(db) };
  }

  // --- RENEWALS ---
  if (method === 'GET' && pathname === '/api/renewals/my') {
    const { student } = requireStudent(db, token);
    return db.renewal_requests
      .filter((r) => r.student_id === student.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((r) => serializeRenewal(db, r));
  }

  if (method === 'GET' && pathname === '/api/renewals') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const stFilter = params.get('status') || '';
    let list = db.renewal_requests
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (stFilter) list = list.filter((r) => r.status === stFilter);
    return list.map((r) => serializeRenewal(db, r));
  }

  if (method === 'POST' && pathname === '/api/renewals') {
    const { student } = requireStudent(db, token);
    const borrow = db.borrow_records.find(
      (b) => b.id === Number(body.borrow_record_id) && b.student_id === student.id
    );
    if (!borrow) throw makeError('Borrow record not found.', 404);
    if (!['ISSUED', 'OVERDUE'].includes(borrow.status)) {
      throw makeError('Only active borrowed books can be renewed.', 400);
    }
    const maxRenewals = getIntSetting(db, 'max_renewals_per_borrow', 2);
    if ((borrow.renewal_count || 0) >= maxRenewals) {
      throw makeError(`Maximum renewal limit (${maxRenewals}) has already been reached.`, 400);
    }
    if (db.renewal_requests.some((r) => r.borrow_record_id === borrow.id && r.status === 'PENDING')) {
      throw makeError('You already have a pending renewal request for this book.', 409);
    }
    const copy = db.book_copies.find((c) => c.id === borrow.book_copy_id);
    if (
      copy &&
      db.waiting_list_entries.some(
        (w) => w.book_id === copy.book_id && (w.status === 'WAITING' || w.status === 'OFFERED')
      )
    ) {
      throw makeError('Renewal is unavailable because another student is currently on the waiting list for this title.', 409);
    }
    const extDays = Number(body.requested_days) || getIntSetting(db, 'renewal_extension_days', 7);
    const req = {
      id: nextId(db.renewal_requests),
      borrow_record_id: borrow.id,
      student_id: student.id,
      requested_days: extDays,
      reason: body.reason || null,
      status: 'PENDING',
      previous_due_date: borrow.due_date,
      new_due_date: null,
      reviewed_by_id: null,
      reviewed_at: null,
      librarian_note: null,
      created_at: new Date().toISOString(),
    };
    db.renewal_requests.push(req);
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    const stUser = db.users.find((u) => u.id === student.user_id);
    addNotification(
      db,
      student.user_id,
      'Renewal Request Submitted',
      `Your ${extDays}-day renewal request for '${book?.title || 'Book'}' has been sent to the librarian.`,
      'INFO'
    );
    notifyLibrarians(
      db,
      'New Book Renewal Request',
      `${stUser?.full_name || 'Student'} (${student.usn}) requested a ${extDays}-day renewal for '${book?.title || 'Book'}'.`,
      'INFO'
    );
    logAudit(db, student.user_id, 'RENEWAL_REQUEST_CREATED', 'renewal_request', req.id, { extDays });
    saveDb();
    return serializeRenewal(db, req);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/renewals\/(\d+)\/review$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const req = db.renewal_requests.find((r) => r.id === Number(m[1]));
    if (!req) throw makeError('Renewal request not found.', 404);
    if (req.status !== 'PENDING') throw makeError(`Renewal request already processed (${req.status}).`, 400);
    const borrow = db.borrow_records.find((b) => b.id === req.borrow_record_id);
    const copy = borrow ? db.book_copies.find((c) => c.id === borrow.book_copy_id) : null;
    const book = copy ? db.books.find((b) => b.id === copy.book_id) : null;
    const st = db.students.find((s) => s.id === req.student_id);
    const now = Date.now();

    if (!body.approve) {
      req.status = 'REJECTED';
      req.reviewed_by_id = actor.id;
      req.reviewed_at = new Date(now).toISOString();
      req.librarian_note = body.librarian_note || 'Renewal request declined by librarian.';
      if (st) {
        addNotification(
          db,
          st.user_id,
          'Renewal Request Declined',
          `Your renewal request for '${book?.title || 'Book'}' was declined.`,
          'WARNING'
        );
      }
      logAudit(db, actor.id, 'RENEWAL_REQUEST_REJECTED', 'renewal_request', req.id);
      saveDb();
      return serializeRenewal(db, req);
    }

    if (!borrow || !['ISSUED', 'OVERDUE'].includes(borrow.status)) {
      throw makeError('Cannot approve renewal because the borrow record is closed.', 400);
    }
    if (
      copy &&
      db.waiting_list_entries.some(
        (w) => w.book_id === copy.book_id && (w.status === 'WAITING' || w.status === 'OFFERED')
      )
    ) {
      throw makeError('Cannot approve renewal while students are on the waiting list for this book.', 409);
    }
    const anchor = Math.max(now, new Date(borrow.due_date).getTime());
    const newDueIso = new Date(anchor + req.requested_days * 86400 * 1000).toISOString();
    borrow.due_date = newDueIso;
    borrow.renewal_count = (borrow.renewal_count || 0) + 1;
    borrow.status = 'ISSUED';
    borrow.reminder_3d_sent = false;
    borrow.reminder_due_sent = false;
    borrow.reminder_overdue_sent = false;

    req.status = 'APPROVED';
    req.new_due_date = newDueIso;
    req.reviewed_by_id = actor.id;
    req.reviewed_at = new Date(now).toISOString();
    req.librarian_note = body.librarian_note || `Extended by ${req.requested_days} days.`;
    if (st) {
      addNotification(
        db,
        st.user_id,
        'Renewal Approved',
        `Your renewal for '${book?.title || 'Book'}' was approved! New deadline: ${newDueIso.slice(0, 10)}.`,
        'SUCCESS'
      );
    }
    logAudit(db, actor.id, 'RENEWAL_REQUEST_APPROVED', 'renewal_request', req.id, { newDueIso });
    saveDb();
    return serializeRenewal(db, req);
  }

  // --- SUGGESTIONS ---
  if (method === 'GET' && pathname === '/api/suggestions/my') {
    const { student } = requireStudent(db, token);
    return db.book_suggestions
      .filter((s) => s.student_id === student.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((s) => serializeSuggestion(db, s));
  }

  if (method === 'GET' && pathname === '/api/suggestions') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const stFilter = params.get('status') || '';
    let list = db.book_suggestions
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (stFilter) list = list.filter((s) => s.status === stFilter);
    return list.map((s) => serializeSuggestion(db, s));
  }

  if (method === 'POST' && pathname === '/api/suggestions') {
    const { student } = requireStudent(db, token);
    const sug = {
      id: nextId(db.book_suggestions),
      student_id: student.id,
      title: String(body.title || '').trim(),
      author: String(body.author || '').trim(),
      isbn: body.isbn ? String(body.isbn).trim() : null,
      reason: String(body.reason || '').trim(),
      status: 'PENDING',
      reviewed_by_id: null,
      reviewed_at: null,
      librarian_note: null,
      created_at: new Date().toISOString(),
    };
    if (!sug.title || !sug.author || !sug.reason) {
      throw makeError('Title, author, and reason are required.', 422);
    }
    db.book_suggestions.push(sug);
    const stUser = db.users.find((u) => u.id === student.user_id);
    notifyLibrarians(
      db,
      'New Book Suggestion',
      `${stUser?.full_name || 'Student'} (${student.usn}) suggested adding '${sug.title}' by ${sug.author}.`,
      'INFO'
    );
    logAudit(db, student.user_id, 'BOOK_SUGGESTION_CREATED', 'book_suggestion', sug.id, { title: sug.title });
    saveDb();
    return serializeSuggestion(db, sug);
  }

  if (method === 'POST' && (m = pathname.match(/^\/api\/suggestions\/(\d+)\/review$/))) {
    const actor = requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    const sug = db.book_suggestions.find((s) => s.id === Number(m[1]));
    if (!sug) throw makeError('Book suggestion not found.', 404);
    sug.status = body.status || 'APPROVED';
    sug.reviewed_by_id = actor.id;
    sug.reviewed_at = new Date().toISOString();
    sug.librarian_note = body.librarian_note || null;
    const st = db.students.find((s) => s.id === sug.student_id);
    if (st) {
      addNotification(
        db,
        st.user_id,
        'Book Suggestion Updated',
        `Your suggestion for '${sug.title}' is now ${sug.status.replace(/_/g, ' ')}.`,
        sug.status === 'REJECTED' ? 'WARNING' : 'SUCCESS'
      );
    }
    logAudit(db, actor.id, 'BOOK_SUGGESTION_REVIEWED', 'book_suggestion', sug.id, { status: sug.status });
    saveDb();
    return serializeSuggestion(db, sug);
  }

  // --- STUDENTS & DIGITAL CARD ---
  if (method === 'GET' && pathname === '/api/students/me/qr') {
    const { user, student } = requireStudent(db, token);
    return buildCardDict(student, user);
  }

  if (method === 'GET' && pathname === '/api/students/me/dashboard') {
    const { user, student } = requireStudent(db, token);
    runMaintenance(db);
    const activeBorrows = db.borrow_records
      .filter((b) => b.student_id === student.id && (b.status === 'ISSUED' || b.status === 'OVERDUE'))
      .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
      .map((b) => serializeBorrow(db, b));

    const activeRes = db.reservations
      .filter((r) => r.student_id === student.id && r.status === 'ACTIVE')
      .sort((a, b) => new Date(a.expires_at) - new Date(b.expires_at))
      .map((r) => serializeReservation(db, r));

    const recentBooks = db.books
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id)
      .slice(0, 6)
      .map((b) => serializeBook(db, b));

    const dept = (student.department || '').toLowerCase();
    const deptCats = dept.includes('electronic') || dept.includes('ece')
      ? ['Electronics', 'Engineering', 'Physics', 'Programming']
      : dept.includes('computer') || dept.includes('cs')
      ? ['Computer Science', 'Programming', 'Mathematics']
      : dept.includes('mechanical')
      ? ['Engineering', 'Physics', 'Mathematics']
      : ['Computer Science', 'Science', 'General Knowledge'];

    const borrowedBookIds = new Set(
      db.borrow_records
        .filter((b) => b.student_id === student.id)
        .map((b) => db.book_copies.find((c) => c.id === b.book_copy_id)?.book_id)
        .filter(Boolean)
    );
    const candidates = db.books
      .filter((b) => deptCats.includes(b.category))
      .map((b) => serializeBook(db, b));
    let recBooks = candidates
      .filter((b) => !borrowedBookIds.has(b.id) && b.available_copies > 0)
      .slice(0, 6);
    if (recBooks.length < 4) recBooks = candidates.slice(0, 6);

    const notifs = db.notifications
      .filter((n) => n.user_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

    const activity = [];
    db.reservations
      .filter((r) => r.student_id === student.id)
      .slice(-5)
      .forEach((r) => {
        const sr = serializeReservation(db, r);
        activity.push({
          id: `res-${r.id}`,
          type: 'RESERVATION',
          status: r.status,
          title: sr.book_title,
          accession_number: sr.accession_number,
          timestamp: r.reserved_at,
          summary: `Reserved copy #${sr.accession_number} (${r.status})`,
        });
      });
    db.borrow_records
      .filter((b) => b.student_id === student.id)
      .slice(-5)
      .forEach((b) => {
        const sb = serializeBorrow(db, b);
        activity.push({
          id: `brw-${b.id}`,
          type: 'BORROW',
          status: sb.status,
          title: sb.book_title,
          accession_number: sb.accession_number,
          timestamp: b.issued_at,
          summary: `Issued copy #${sb.accession_number} (${sb.status})`,
        });
      });
    activity.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));

    return {
      digital_card: await buildCardDict(student, user),
      stats: {
        total_borrowed: activeBorrows.length,
        active_reservations: activeRes.length,
        due_soon: activeBorrows.filter((b) => b.is_due_soon).length,
        overdue: activeBorrows.filter((b) => b.is_overdue).length,
        unread_notifications: notifs.filter((n) => !n.is_read).length,
        waiting_list: db.waiting_list_entries.filter(
          (w) => w.student_id === student.id && (w.status === 'WAITING' || w.status === 'OFFERED')
        ).length,
      },
      active_borrows: activeBorrows,
      active_reservations: activeRes,
      upcoming_deadlines: activeBorrows.filter((b) => b.remaining_days <= 7),
      recently_added_books: recentBooks,
      recommended_books: recBooks,
      notifications: notifs.slice(0, 6),
      recent_activity: activity.slice(0, 8),
    };
  }

  if (method === 'GET' && pathname === '/api/students/lookup') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    let clean = (params.get('query') || '').trim();
    clean = clean.replace(/^LIBRIX:CARD:/i, '').replace(/^LIBRIX-CARD:/i, '').trim().toLowerCase();
    const student = db.students.find(
      (s) =>
        s.qr_verification_token.toLowerCase() === clean ||
        s.digital_card_id.toLowerCase() === clean ||
        s.usn.toLowerCase() === clean
    );
    if (!student) {
      throw makeError(`No student found matching Student ID, Digital Card ID, or QR token '${clean}'.`, 404);
    }
    const u = db.users.find((x) => x.id === student.user_id);
    return {
      student: {
        id: student.id,
        user_id: student.user_id,
        full_name: u?.full_name || 'Student',
        email: u?.email || '',
        phone: u?.phone || null,
        usn: student.usn,
        department: student.department,
        semester: student.semester,
        digital_card_id: student.digital_card_id,
        is_active: Boolean(u?.is_active),
      },
      active_reservations: db.reservations
        .filter((r) => r.student_id === student.id && r.status === 'ACTIVE')
        .map((r) => serializeReservation(db, r)),
      active_borrows: db.borrow_records
        .filter((b) => b.student_id === student.id && (b.status === 'ISSUED' || b.status === 'OVERDUE'))
        .map((b) => serializeBorrow(db, b)),
    };
  }

  if (method === 'GET' && pathname === '/api/students') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    let clean = (params.get('q') || '').trim().replace(/^LIBRIX:CARD:/i, '').toLowerCase();
    let list = db.students.map((s) => {
      const u = db.users.find((x) => x.id === s.user_id);
      return {
        id: s.id,
        user_id: s.user_id,
        full_name: u?.full_name || 'Student',
        email: u?.email || '',
        phone: u?.phone || null,
        is_active: Boolean(u?.is_active),
        usn: s.usn,
        department: s.department,
        semester: s.semester,
        digital_card_id: s.digital_card_id,
        active_reservations: db.reservations.filter((r) => r.student_id === s.id && r.status === 'ACTIVE').length,
        active_borrows: db.borrow_records.filter(
          (b) => b.student_id === s.id && (b.status === 'ISSUED' || b.status === 'OVERDUE')
        ).length,
        overdue_borrows: db.borrow_records.filter((b) => b.student_id === s.id && b.status === 'OVERDUE').length,
        created_at: s.created_at,
      };
    });
    if (clean) {
      list = list.filter(
        (s) =>
          s.digital_card_id.toLowerCase().includes(clean) ||
          s.usn.toLowerCase().includes(clean) ||
          s.full_name.toLowerCase().includes(clean) ||
          s.email.toLowerCase().includes(clean) ||
          s.department.toLowerCase().includes(clean)
      );
    }
    return list.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  }

  // --- NOTIFICATIONS ---
  if (method === 'GET' && pathname === '/api/notifications') {
    const user = requireAuth(db, token);
    runMaintenance(db);
    const unreadOnly = params.get('unread_only') === 'true';
    let list = db.notifications
      .filter((n) => n.user_id === user.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (unreadOnly) list = list.filter((n) => !n.is_read);
    return list;
  }

  if (method === 'PATCH' && (m = pathname.match(/^\/api\/notifications\/(\d+)\/read$/))) {
    const user = requireAuth(db, token);
    const n = db.notifications.find((x) => x.id === Number(m[1]) && x.user_id === user.id);
    if (!n) throw makeError('Notification not found.', 404);
    n.is_read = true;
    saveDb();
    return { ...n };
  }

  if (method === 'POST' && pathname === '/api/notifications/read-all') {
    const user = requireAuth(db, token);
    db.notifications.filter((n) => n.user_id === user.id).forEach((n) => (n.is_read = true));
    saveDb();
    return { message: 'All notifications marked as read.' };
  }

  // --- DASHBOARDS & ANALYTICS ---
  if (method === 'GET' && pathname === '/api/dashboard/public-stats') {
    runMaintenance(db);
    return {
      total_titles: db.books.length,
      total_copies: db.book_copies.length,
      available_copies: db.book_copies.filter((c) => c.status === 'AVAILABLE').length,
      total_students: db.students.length,
      categories_count: new Set(db.books.map((b) => b.category)).size,
    };
  }

  if (method === 'GET' && pathname === '/api/dashboard/librarian') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const now = Date.now();
    const countCopy = (st) => db.book_copies.filter((c) => c.status === st).length;
    const allBorrows = db.borrow_records.map((b) => serializeBorrow(db, b));
    return {
      stats: {
        total_book_titles: db.books.length,
        total_physical_copies: db.book_copies.length,
        available_copies: countCopy('AVAILABLE'),
        issued_copies: countCopy('ISSUED'),
        reserved_copies: countCopy('RESERVED'),
        overdue_books: allBorrows.filter((b) => b.is_overdue).length,
        sold_copies: countCopy('SOLD'),
        maintenance_copies: countCopy('MAINTENANCE'),
        pending_purchase_requests: db.purchase_requests.filter((p) => p.status === 'PENDING').length,
        pending_renewal_requests: db.renewal_requests.filter((r) => r.status === 'PENDING').length,
        active_waitlist: db.waiting_list_entries.filter((w) => w.status === 'WAITING' || w.status === 'OFFERED').length,
        pending_suggestions: db.book_suggestions.filter((s) => s.status === 'PENDING').length,
      },
      active_reservations: db.reservations
        .filter((r) => r.status === 'ACTIVE')
        .sort((a, b) => new Date(a.expires_at) - new Date(b.expires_at))
        .slice(0, 8)
        .map((r) => serializeReservation(db, r)),
      recent_reservations: db.reservations
        .slice()
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, 8)
        .map((r) => serializeReservation(db, r)),
      recent_issues: allBorrows
        .slice()
        .sort((a, b) => new Date(b.issued_at) - new Date(a.issued_at))
        .slice(0, 8),
      upcoming_due_dates: allBorrows
        .filter((b) => b.status === 'ISSUED' && !b.is_overdue && new Date(b.due_date).getTime() <= now + 5 * 86400 * 1000)
        .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
        .slice(0, 8),
      overdue_records: allBorrows
        .filter((b) => b.is_overdue)
        .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
        .slice(0, 8),
      pending_purchase_requests: db.purchase_requests
        .filter((p) => p.status === 'PENDING')
        .slice(0, 8)
        .map((p) => serializePurchaseRequest(db, p)),
      pending_renewal_requests: db.renewal_requests
        .filter((r) => r.status === 'PENDING')
        .slice(0, 8)
        .map((r) => serializeRenewal(db, r)),
      active_waitlist_entries: db.waiting_list_entries
        .filter((w) => w.status === 'WAITING' || w.status === 'OFFERED')
        .slice(0, 8)
        .map((w) => serializeWaitlist(db, w)),
      pending_suggestions: db.book_suggestions
        .filter((s) => s.status === 'PENDING')
        .slice(0, 8)
        .map((s) => serializeSuggestion(db, s)),
      recent_returns: allBorrows
        .filter((b) => b.status === 'RETURNED')
        .sort((a, b) => new Date(b.returned_at) - new Date(a.returned_at))
        .slice(0, 8),
    };
  }

  if (method === 'GET' && pathname === '/api/dashboard/librarian/reports') {
    requireAuth(db, token, ['LIBRARIAN', 'ADMIN']);
    runMaintenance(db);
    const charts = buildAnalyticsCharts(db);
    return {
      charts,
      summary: {
        total_students: db.students.length,
        total_books: db.books.length,
        total_copies: db.book_copies.length,
        total_borrows_all_time: db.borrow_records.length,
        total_reservations_all_time: db.reservations.length,
        total_sales: db.sales.length,
        total_sales_revenue: charts.purchase_statistics.total_revenue,
      },
    };
  }

  if (method === 'GET' && pathname === '/api/dashboard/admin') {
    requireAuth(db, token, ['ADMIN']);
    runMaintenance(db);
    const charts = buildAnalyticsCharts(db);
    return {
      stats: {
        total_students: db.students.length,
        total_librarians: db.users.filter((u) => u.role === 'LIBRARIAN').length,
        total_books: db.books.length,
        total_physical_copies: db.book_copies.length,
        available_inventory: db.book_copies.filter((c) => c.status === 'AVAILABLE').length,
        active_borrowing_records: db.borrow_records.filter(
          (b) => b.status === 'ISSUED' || b.status === 'OVERDUE'
        ).length,
        active_reservations: db.reservations.filter((r) => r.status === 'ACTIVE').length,
        overdue_records: db.borrow_records.filter((b) => b.status === 'OVERDUE').length,
        total_sales: db.sales.length,
        total_sales_revenue: charts.purchase_statistics.total_revenue,
      },
      charts,
    };
  }

  // --- ADMIN ---
  if (method === 'GET' && pathname === '/api/admin/users') {
    requireAuth(db, token, ['ADMIN']);
    const roleFilter = params.get('role') || '';
    let list = db.users.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    if (roleFilter) list = list.filter((u) => u.role === roleFilter);
    return list.map((u) => serializeUser(db, u));
  }

  if (method === 'POST' && pathname === '/api/admin/staff') {
    const actor = requireAuth(db, token, ['ADMIN']);
    if (!['LIBRARIAN', 'ADMIN'].includes(body.role)) {
      throw makeError('Only LIBRARIAN or ADMIN accounts can be created via this endpoint.', 422);
    }
    const email = String(body.email || '').trim().toLowerCase();
    const username = String(body.username || email.split('@')[0]).trim();
    if (db.users.some((u) => u.email.toLowerCase() === email || u.username.toLowerCase() === username.toLowerCase())) {
      throw makeError('A user with this username or email already exists.', 409);
    }
    const nowIso = new Date().toISOString();
    const newUser = {
      id: nextId(db.users),
      username,
      email,
      password: String(body.password || 'Librix@123'),
      role: body.role,
      full_name: String(body.full_name || '').trim(),
      phone: body.phone || null,
      is_active: true,
      created_at: nowIso,
    };
    db.users.push(newUser);
    if (body.role === 'LIBRARIAN') {
      db.librarians.push({
        id: nextId(db.librarians),
        user_id: newUser.id,
        employee_id: body.employee_id || `LIB-STAFF-${String(db.librarians.length + 1).padStart(3, '0')}`,
        desk_section: body.desk_section || 'Main Circulation Desk',
        created_at: nowIso,
      });
    }
    logAudit(db, actor.id, 'STAFF_ACCOUNT_CREATED', 'user', newUser.id, { role: body.role, username });
    saveDb();
    return serializeUser(db, newUser);
  }

  if (method === 'PATCH' && (m = pathname.match(/^\/api\/admin\/users\/(\d+)$/))) {
    const actor = requireAuth(db, token, ['ADMIN']);
    const target = db.users.find((u) => u.id === Number(m[1]));
    if (!target) throw makeError('User not found.', 404);
    if (target.id === actor.id && body.is_active === false) {
      throw makeError('You cannot deactivate your own administrator account.', 400);
    }
    ['full_name', 'phone', 'role', 'is_active'].forEach((k) => {
      if (body[k] !== undefined) target[k] = body[k];
    });
    logAudit(db, actor.id, 'USER_UPDATED', 'user', target.id, body);
    saveDb();
    return serializeUser(db, target);
  }

  if (method === 'GET' && pathname === '/api/admin/settings') {
    requireAuth(db, token, ['ADMIN']);
    return db.system_settings.map((s) => ({ ...s }));
  }

  if (method === 'PUT' && (m = pathname.match(/^\/api\/admin\/settings\/([^/]+)$/))) {
    const actor = requireAuth(db, token, ['ADMIN']);
    const key = decodeURIComponent(m[1]);
    const row = db.system_settings.find((s) => s.key === key);
    if (!row) throw makeError(`Setting '${key}' not found.`, 404);
    row.value = String(body.value ?? '');
    row.updated_at = new Date().toISOString();
    logAudit(db, actor.id, 'SETTING_UPDATED', 'system_setting', key, { value: row.value });
    saveDb();
    return { ...row };
  }

  if (method === 'GET' && pathname === '/api/admin/audit-logs') {
    requireAuth(db, token, ['ADMIN']);
    const limit = Math.min(500, Math.max(1, Number(params.get('limit') || 120)));
    return db.audit_logs
      .slice()
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at) || b.id - a.id)
      .slice(0, limit)
      .map((l) => {
        const actor = l.actor_user_id ? db.users.find((u) => u.id === l.actor_user_id) : null;
        return {
          ...l,
          actor_name: actor?.full_name || 'System',
          actor_role: actor?.role || 'SYSTEM',
        };
      });
  }

  if (method === 'GET' && pathname === '/api/admin/backups') {
    requireAuth(db, token, ['ADMIN']);
    return db.backups
      .slice()
      .sort((a, b) => b.created_at - a.created_at)
      .map(({ filename, size_bytes, created_at }) => ({ filename, size_bytes, created_at }));
  }

  if (method === 'POST' && pathname === '/api/admin/backups') {
    const actor = requireAuth(db, token, ['ADMIN']);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `librix-backup-${stamp}.json`;
    const snapshot = JSON.stringify(
      {
        exported_at: new Date().toISOString(),
        mode: 'standalone-mock',
        counts: {
          users: db.users.length,
          students: db.students.length,
          books: db.books.length,
          book_copies: db.book_copies.length,
          reservations: db.reservations.length,
          borrow_records: db.borrow_records.length,
          sales: db.sales.length,
        },
        data: {
          books: db.books,
          book_copies: db.book_copies,
          reservations: db.reservations,
          borrow_records: db.borrow_records,
          waiting_list_entries: db.waiting_list_entries,
          renewal_requests: db.renewal_requests,
          purchase_requests: db.purchase_requests,
          sales: db.sales,
          book_suggestions: db.book_suggestions,
          condition_history: db.condition_history,
          system_settings: db.system_settings,
        },
      },
      null,
      2
    );
    const entry = {
      filename,
      size_bytes: snapshot.length,
      created_at: Math.floor(Date.now() / 1000),
      content: snapshot,
    };
    db.backups.push(entry);
    logAudit(db, actor.id, 'DATABASE_BACKUP_CREATED', 'backup', filename);
    saveDb();
    return { filename: entry.filename, size_bytes: entry.size_bytes, created_at: entry.created_at };
  }

  throw makeError(`Unhandled mock endpoint: ${method} ${pathname}`, 404);
}

export async function mockDownloadFile(rawPath, filename, token = null) {
  const db = loadDb();
  requireAuth(db, token, ['ADMIN', 'LIBRARIAN']);
  const parsedUrl = new URL(rawPath, 'http://librix.local');
  const m = parsedUrl.pathname.match(/^\/api\/admin\/backups\/([^/]+)\/download$/);
  if (!m) throw makeError('Download endpoint not found.', 404);
  const name = decodeURIComponent(m[1]);
  const backup = db.backups.find((b) => b.filename === name);
  if (!backup) throw makeError('Backup file not found.', 404);

  const blob = new Blob([backup.content], { type: 'application/json' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
