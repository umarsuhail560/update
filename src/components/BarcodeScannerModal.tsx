import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeScanner } from 'html5-qrcode';
import { X, Camera, Barcode, ArrowRight, Upload } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface BarcodeScannerModalProps {
  onScanBarcode: (barcode: string) => void;
  onClose: () => void;
  onFallbackToPhotos: () => void;
}

const SAMPLE_BARCODES = [
  { label: 'Vita Marie', code: '8901063014473' },
  { label: 'Good Day', code: '8901063092884' },
  { label: '50-50', code: '8901063016613' },
  { label: 'Amul Milk', code: '8901262260121' },
  { label: 'Oreo', code: '7622300336738' },
  { label: 'Maggi', code: '8901058851564' },
  { label: 'Nutella', code: '3017620422003' },
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  onScanBarcode,
  onClose,
  onFallbackToPhotos,
}) => {
  const { t } = useTheme();
  const [manualCode, setManualCode] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [decodingImage, setDecodingImage] = useState<boolean>(false);
  const scannerRef = useRef<Html5QrcodeScanner | null>(null);
  const onScanRef = useRef(onScanBarcode);
  onScanRef.current = onScanBarcode;

  useEffect(() => {
    const scanner = new Html5QrcodeScanner(
      'barcode-reader',
      {
        fps: 10,
        qrbox: { width: 250, height: 150 },
        aspectRatio: 1.5,
      },
      false
    );
    scannerRef.current = scanner;

    scanner.render(
      (decodedText) => {
        if (decodedText) {
          scanner.clear().catch(() => {});
          onScanRef.current(decodedText);
        }
      },
      () => {
        // Ignore frame misses
      }
    );

    return () => {
      if (scannerRef.current) {
        scannerRef.current.clear().catch(() => {});
      }
    };
  }, []);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) {
      setErrorMsg(t.enterValidBarcode);
      return;
    }
    onScanRef.current(manualCode.trim());
  };

  const handleBarcodeImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setDecodingImage(true);
    try {
      const tempId = `barcode-file-decoder-${Date.now()}`;
      const el = document.createElement('div');
      el.id = tempId;
      el.style.display = 'none';
      document.body.appendChild(el);
      try {
        const html5Qr = new Html5Qrcode(tempId, false);
        const decoded = await html5Qr.scanFile(file, false);
        await html5Qr.clear();
        if (decoded) {
          onScanRef.current(decoded);
          return;
        }
      } finally {
        el.remove();
      }
      setErrorMsg('No barcode detected in that image. Try cropping closer or entering the digits.');
    } catch {
      setErrorMsg('Could not read barcode from image. Ensure barcode bars are sharp.');
    } finally {
      setDecodingImage(false);
      e.target.value = '';
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/65 dark:bg-slate-950/85 backdrop-blur-sm sm:p-4">
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl text-slate-900 dark:text-slate-100 flex flex-col max-h-[92vh] pb-safe">
        <div className="sm:hidden pt-2.5 flex justify-center">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-600/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
              <Barcode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold font-['Outfit'] truncate">{t.scanProductBarcode}</h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{t.pointCameraBarcode}</p>
            </div>
          </div>
          <button
            type="button"
            data-back-dismiss onClick={onClose}
            aria-label="Close scanner"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4">
          <div className="rounded-xl overflow-hidden bg-slate-100 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800">
            <div id="barcode-reader" className="w-full text-slate-800 dark:text-slate-200" />
          </div>

          <label className="w-full h-11 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold text-xs rounded-xl flex items-center justify-center gap-2 cursor-pointer transition-colors">
            <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{decodingImage ? 'Decoding Barcode...' : 'Upload Barcode Image (Offline)'}</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleBarcodeImageUpload}
              disabled={decodingImage}
              className="hidden"
            />
          </label>

          {/* Manual Barcode Entry */}
          <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
            <form onSubmit={handleManualSubmit} className="space-y-2">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                {t.typeBarcodeManually}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder={t.barcodePlaceholder}
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="flex-1 h-11 bg-slate-50 dark:bg-[#090D16] border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 text-[15px] sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500 font-mono"
                />
                <button
                  type="submit"
                  className="h-11 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors flex-shrink-0"
                >
                  <span>{t.scanBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {errorMsg && <p className="text-xs text-rose-600 dark:text-rose-400">{errorMsg}</p>}
            </form>

            {/* Quick Everyday Product Barcodes */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Try instant offline samples:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_BARCODES.map((sample) => (
                  <button
                    key={sample.code}
                    type="button"
                    onClick={() => onScanRef.current(sample.code)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 dark:hover:text-emerald-300 text-[11px] font-semibold text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onFallbackToPhotos}
            className="w-full h-11 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>{t.uploadPhotoInstead}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
