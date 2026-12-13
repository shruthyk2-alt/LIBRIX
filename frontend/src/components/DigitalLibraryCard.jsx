import React, { useState } from 'react';
import { Download, Maximize2, Printer, ShieldCheck } from 'lucide-react';
import { LibrixLogo } from './LibrixLogo';
import { Modal } from './UI';

export function DigitalLibraryCard({ card, showActions = true }) {
  const [qrModalOpen, setQrModalOpen] = useState(false);

  if (!card) return null;

  const initials = (card.student_name || 'S')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleDownloadPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Deep Navy card background
    ctx.fillStyle = '#10264A';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle accent bar
    ctx.fillStyle = '#3978D5';
    ctx.fillRect(0, 0, canvas.width, 14);

    // Header text
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Inter, Arial, sans-serif';
    ctx.fillText('LIBRIX', 54, 78);

    ctx.fillStyle = '#EAF2FF';
    ctx.font = '600 15px Inter, Arial, sans-serif';
    ctx.fillText('DIGITAL LIBRARY CARD  ·  YOUR LIBRARY. ONE DIGITAL SPACE.', 54, 108);

    // Status pill
    ctx.fillStyle = '#238653';
    ctx.fillRect(760, 50, 146, 36);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px Inter, Arial, sans-serif';
    ctx.fillText(`STATUS: ${card.status || 'ACTIVE'}`, 776, 74);

    // Avatar circle
    ctx.fillStyle = '#3978D5';
    ctx.beginPath();
    ctx.arc(98, 200, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(initials, 98, 211);
    ctx.textAlign = 'left';

    // Student name & department
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 34px Inter, Arial, sans-serif';
    ctx.fillText(card.student_name || '', 168, 194);

    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 18px Inter, Arial, sans-serif';
    ctx.fillText(card.department || '', 168, 228);

    // Structured fields
    const fields = [
      ['STUDENT ID', card.student_id || card.usn || ''],
      ['DIGITAL CARD ID', card.digital_card_id || ''],
      ['SEMESTER', `Semester ${card.semester || ''}`],
    ];
    fields.forEach(([label, val], idx) => {
      const y = 305 + idx * 64;
      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 13px Inter, Arial, sans-serif';
      ctx.fillText(label, 54, y);
      ctx.fillStyle = idx === 1 ? '#EAF2FF' : '#FFFFFF';
      ctx.font = 'bold 22px monospace';
      ctx.fillText(val, 54, y + 28);
    });

    const finalizeDownload = () => {
      const link = document.createElement('a');
      link.download = `LIBRIX-Card-${card.digital_card_id || card.usn}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };

    if (card.qr_data_url) {
      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(640, 175, 250, 250);
        ctx.drawImage(qrImg, 655, 190, 220, 220);
        ctx.fillStyle = '#CBD5E1';
        ctx.font = '500 14px Inter, Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SCAN AT LIBRARY DESK', 765, 452);
        finalizeDownload();
      };
      qrImg.onerror = finalizeDownload;
      qrImg.src = card.qr_data_url;
    } else {
      finalizeDownload();
    }
  };

  return (
    <>
      <div className="relative overflow-hidden rounded-2xl bg-[#10264A] p-6 text-white shadow-card ring-1 ring-white/10">
        <div className="h-1.5 w-full bg-[#3978D5] absolute top-0 left-0" />

        <div className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-center pt-1">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <LibrixLogo dark />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#238653]/25 px-3 py-1 text-[11px] font-semibold tracking-wide text-emerald-200 ring-1 ring-[#238653]/60">
                <ShieldCheck className="h-3.5 w-3.5" />
                STATUS: {card.status || 'ACTIVE'}
              </span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#3978D5] text-base font-bold text-white ring-2 ring-white/20">
                {initials}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-[#EAF2FF]/75">
                  LIBRIX Digital Library Card
                </p>
                <h3 className="truncate text-xl font-bold tracking-tight text-white">
                  {card.student_name}
                </h3>
                <p className="truncate text-xs text-slate-300">
                  {card.department} · Semester {card.semester}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 rounded-xl bg-white/5 p-3.5 text-xs ring-1 ring-white/10">
              <div>
                <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-300">
                  Student ID
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-white">
                  {card.student_id || card.usn}
                </span>
              </div>
              <div>
                <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-300">
                  Digital Card ID
                </span>
                <span className="mt-0.5 block font-mono text-sm font-semibold text-[#EAF2FF]">
                  {card.digital_card_id}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center gap-2.5 self-start sm:self-center">
            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              className="group relative rounded-xl bg-white p-2.5 shadow-md transition-transform hover:scale-[1.02]"
              title="Click to enlarge QR code"
            >
              {card.qr_data_url ? (
                <img
                  src={card.qr_data_url}
                  alt={`QR Code for ${card.digital_card_id}`}
                  className="h-28 w-28 object-contain"
                />
              ) : (
                <div className="flex h-28 w-28 items-center justify-center text-xs text-slate-400">
                  QR Ready
                </div>
              )}
              <span className="absolute bottom-1.5 right-1.5 rounded bg-[#10264A]/80 p-1 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Maximize2 className="h-3 w-3" />
              </span>
            </button>
            <span className="text-[10px] font-medium tracking-wide text-slate-300">
              Secure Card Verification QR
            </span>

            {showActions && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3978D5] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#2B64BA]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/20"
                  title="Print card"
                >
                  <Printer className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        title="Digital Library Card QR Code"
        subtitle={`${card.student_name} · ${card.digital_card_id} (${card.student_id || card.usn})`}
        maxWidth="max-w-sm"
      >
        <div className="flex flex-col items-center space-y-4 text-center">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {card.qr_data_url && (
              <img
                src={card.qr_data_url}
                alt="Enlarged Library Card QR"
                className="h-60 w-60 object-contain"
              />
            )}
          </div>
          <p className="text-xs text-slate-500">
            Present this QR code to the librarian at the circulation desk for instant verification
            and pickup confirmation.
          </p>
          <button type="button" onClick={handleDownloadPng} className="btn-primary w-full">
            <Download className="h-4 w-4" />
            Download Digital Card (PNG)
          </button>
        </div>
      </Modal>
    </>
  );
}
