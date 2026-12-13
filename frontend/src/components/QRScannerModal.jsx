import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Upload } from 'lucide-react';
import { Modal } from './UI';

export function QRScannerModal({ open, onClose, onDecoded }) {
  const scannerRef = useRef(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [error, setError] = useState('');

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null;
      setCameraActive(false);
    }
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setError('');
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const startCamera = async () => {
    setError('');
    try {
      const html5QrCode = new Html5Qrcode('librix-qr-reader');
      scannerRef.current = html5QrCode;
      setCameraActive(true);
      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          await stopCamera();
          onDecoded(decodedText);
          onClose();
        },
        () => {}
      );
    } catch (err) {
      setCameraActive(false);
      setError(
        'Camera access unavailable in this browser/device. You can upload a QR card image below or enter the Digital Card ID directly.'
      );
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      await stopCamera();
      const html5QrCode = new Html5Qrcode('librix-qr-file-helper');
      const decodedText = await html5QrCode.scanFile(file, true);
      html5QrCode.clear();
      onDecoded(decodedText);
      onClose();
    } catch {
      setError('Could not detect a valid LIBRIX QR code in the selected image.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan Student Digital Library Card QR"
      subtitle="Use your webcam or upload a Digital Library Card QR screenshot"
      maxWidth="max-w-md"
    >
      <div className="space-y-4">
        {error && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {error}
          </div>
        )}

        <div
          id="librix-qr-reader"
          className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50"
        >
          {!cameraActive && (
            <div className="p-6 text-center">
              <Camera className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-2 text-xs text-slate-500">
                Click &ldquo;Start Camera&rdquo; to scan a student&apos;s QR pass live.
              </p>
            </div>
          )}
        </div>
        <div id="librix-qr-file-helper" className="hidden" />

        <div className="flex flex-wrap gap-2.5">
          {!cameraActive ? (
            <button type="button" onClick={startCamera} className="btn-primary flex-1">
              <Camera className="h-4 w-4" />
              Start Camera
            </button>
          ) : (
            <button type="button" onClick={stopCamera} className="btn-secondary flex-1">
              Stop Camera
            </button>
          )}

          <label className="btn-secondary flex-1 cursor-pointer">
            <Upload className="h-4 w-4" />
            Upload QR Image
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </Modal>
  );
}
