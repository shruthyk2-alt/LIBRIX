export function formatDateTime(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatCurrency(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  return `₹${Number(amount).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCountdown(targetIso) {
  if (!targetIso) return { text: '—', expired: true, ms: 0 };
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) {
    const overdueMs = Math.abs(diff);
    const days = Math.floor(overdueMs / 86400000);
    const hours = Math.floor((overdueMs % 86400000) / 3600000);
    return {
      text: days > 0 ? `Overdue by ${days}d ${hours}h` : `Overdue by ${hours}h`,
      expired: true,
      ms: diff,
    };
  }
  const days = Math.floor(diff / 86400000);
  const hours = Math.floor((diff % 86400000) / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  const secs = Math.floor((diff % 60000) / 1000);

  if (days > 0) {
    return { text: `${days}d ${hours}h ${mins}m left`, expired: false, ms: diff };
  }
  return {
    text: `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`,
    expired: false,
    ms: diff,
  };
}

export function getRoleHomePath(role) {
  if (role === 'STUDENT') return '/student';
  if (role === 'LIBRARIAN') return '/librarian';
  if (role === 'ADMIN') return '/admin';
  return '/';
}
