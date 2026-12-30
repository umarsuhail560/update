import { VersionPanel } from './components/VersionPanel';
import {Capacitor} from '@capacitor/core';
import React, { useEffect, useState } from 'react';
import { BrowserRouter, useLocation, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { PWAProvider, usePWAInstall } from './context/PWAContext';
import { SpeechProvider } from './context/SpeechContext';
import { FoodScan } from './types';
import { readReport, analyzeBarcodeOfflineFirst, saveScanToFirestore, syncOfflineData } from './services/scanService';
import { ensureCatalogSeeded } from './db/localFoodDb';
import { Loader2, Barcode, AlertTriangle, PlusCircle, Camera, X } from 'lucide-react';

// Components
import { SplashScreen } from './components/SplashScreen';
import { Header } from './components/Header';
import { OfflineIndicator } from './components/OfflineIndicator';
import { BottomNav } from './components/BottomNav';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';

import { PWAInstallModal } from './components/PWAInstallButton';
import { AddProductModal } from './components/AddProductModal';

// Pages
import { DashboardPage } from './pages/DashboardPage';
import { ScannerPage } from './pages/ScannerPage';
import { ResultPage } from './pages/ResultPage';
import { SearchPage } from './pages/SearchPage';
import { HistoryPage } from './pages/HistoryPage';
import { ProfilePage } from './pages/ProfilePage';
import { Privacy } from './pages/Privacy';
import { DeleteAccount } from './pages/DeleteAccount';
import { SettingsPage } from './pages/SettingsPage';
import { AuthPage } from './pages/AuthPage';
import { ComparePage } from './pages/ComparePage';
import { AdminPage } from './pages/AdminPage';

function AppContent() {
  const navigate = useNavigate();
  const {pathname, state, key} = useLocation();
  useEffect(()=>{window.scrollTo(0,0)},[pathname]);
  const { t } = useTheme();
  const { userProfile, updateUserStats } = useAuth();
  const { deferredPrompt, triggerInstallOrGuide } = usePWAInstall();

  const [showSplash, setShowSplash] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
      (window.navigator as { standalone?: boolean }).standalone === true
    );
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showBarcodeModal, setShowBarcodeModal] = useState(false);
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);
  const [unknownBarcodeMsg, setUnknownBarcodeMsg] = useState<string>('');
  const [addModalBarcode, setAddModalBarcode] = useState<string | null>(null);
  const goBack = () => {
    if (window.history.state?.idx > 0) navigate(-1);
    else navigate('/', {replace:true});
  };

  useEffect(() => {
    function handleBack(event: Event) {
      const dialogs = document.querySelectorAll<HTMLButtonElement>('button[data-back-dismiss]');
      const dismiss = dialogs[dialogs.length-1];
      if (dismiss) {
        event.preventDefault();
        dismiss.click();
      } else if (barcodeLoading) {
        event.preventDefault();
      } else if (window.history.state?.idx > 0 || pathname !== '/') {
        event.preventDefault();
        goBack();
      }
    }
    window.addEventListener('nutriscan-back', handleBack);
    return () => window.removeEventListener('nutriscan-back', handleBack);
  }, [pathname, navigate, barcodeLoading]);

  const uid = userProfile?.uid || 'guest';
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  // Only the reference belongs in browser history. Never put camera images there.
  const [active, setActive] = useState<{ref:string; scan:FoodScan} | null>(null);
  const reportRef = pathname==='/result' && state?.owner===uid ? state.reportRef : null;
  const [restored,setRestored] = useState<{key:string; owner:string; scan:FoodScan|null} | null>(null);
  const live = active && active.ref===reportRef && active.scan.userId===uid ? active.scan : null;
  const restoredHere = restored?.key===key && restored.owner===uid;
  const currentScan = live ?? (restoredHere ? restored.scan : null);
  useEffect(()=>{
    setActive(null);
    setRestored(null);
    try { sessionStorage.removeItem('nutriscan_active_scan_'+uid); } catch {}
  },[uid]);
  useEffect(()=>{
    if(!reportRef) {
      setRestored(null);
      setActive(previous=>previous?.scan.id ? null : previous);
      return;
    }
    if(live || !state?.scanId) return;
    let cancelled=false;
    readReport(uid,state.scanId).catch(()=>null).then(scan=>{
      if(!cancelled) setRestored({key,owner:uid,scan});
    });
    return ()=>{cancelled=true;};
  },[key,uid,reportRef,live,state?.scanId]);

  const openReport = (scan:FoodScan, replace=false) => {
    if (scan.userId!==uid) return;
    const ref=crypto.randomUUID();
    setActive({ref,scan});
    navigate('/result',{replace,state:{owner:uid,reportRef:ref,scanId:scan.id}});
  };

  useEffect(() => {
    void ensureCatalogSeeded();
  }, []);

  useEffect(() => {
    const onOnline = () => {
      void syncOfflineData(userProfile?.uid).catch(() => window.dispatchEvent(new Event("scan-sync-error")));
    };
    window.addEventListener('online', onOnline);
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      void syncOfflineData(userProfile?.uid).catch(() => window.dispatchEvent(new Event("scan-sync-error")));
    }
    return () => window.removeEventListener('online', onOnline);
  }, [userProfile?.uid]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleInstallPWA = () => {
    void triggerInstallOrGuide();
  };

  const handleBarcodeScan = async (barcode: string) => {
    setShowBarcodeModal(false);
    setBarcodeLoading(true);
    try {
      const uid = userProfile?.uid || 'guest';
      const res = await analyzeBarcodeOfflineFirst(barcode, uid);
      if (res.found && res.data) {
        const isHealthy = (res.data.healthScore || 50) >= 60;
        const { id: _ignoreId, ...rest } = res.data;
        const scanPayload: Omit<FoodScan, 'id'> = {
          ...rest,
          userId: uid,
          createdAt: res.data.createdAt || new Date().toISOString(),
          isFavorite: false,
        };
        const saved = await saveScanToFirestore(scanPayload, uid);
        await updateUserStats(isHealthy);
        openReport(saved);
      } else {
        setUnknownBarcode(res.barcode || barcode);
        setUnknownBarcodeMsg(res.message || t.barcodeUnavailableMsg);
      }
    } catch {
      showToast(t.barcodeFailedMsg);
    } finally {
      setBarcodeLoading(false);
    }
  };

  const handleSelectScan = (scan: FoodScan) => {
    openReport(scan);
  };

  if (showSplash) {
    return <SplashScreen onFinish={() => setShowSplash(false)} />;
  }

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 flex flex-col app-shell selection:bg-emerald-500 selection:text-white transition-colors">
      <Header
        onOpenAuth={() => {
          setAuthNotice(null);
          setShowAuthModal(true);
        }}
        onOpenProfile={() => navigate('/profile')}
        deferredPrompt={deferredPrompt}
        onInstallPWA={handleInstallPWA}
      />

      <OfflineIndicator />
      <VersionPanel />

      <PWAInstallModal />

      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[90%] bg-slate-900 dark:bg-slate-800 text-white px-4 py-3 rounded-2xl text-xs font-semibold shadow-2xl border border-slate-700 text-center">
          {toastMsg}
        </div>
      )}

      {barcodeLoading && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/75 backdrop-blur-sm p-6 text-white text-center space-y-3">
          <div className="scan-light barcode-light" role="status">
            <i aria-hidden="true" />
            <div><Barcode size={44} className="mx-auto mb-3"/><strong>Looking up barcode</strong></div>
          </div>
          <p className="text-xs text-slate-300 max-w-xs">{t.analyzingDetails}</p>
        </div>
      )}

      {/* Honest Unknown Barcode Prompt (Mobile Bottom Sheet / Modal) */}
      {unknownBarcode && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/70 dark:bg-slate-950/85 backdrop-blur-sm sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 pb-safe space-y-4 shadow-2xl">
            <div className="sm:hidden w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700 mx-auto -mt-1" />
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2.5 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex-shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold font-['Outfit'] text-slate-900 dark:text-white">
                    Product Not Found Locally
                  </h3>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    Barcode: {unknownBarcode}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close prompt"
                data-back-dismiss onClick={() => setUnknownBarcode(null)}
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 flex items-center justify-center flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {unknownBarcodeMsg}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
              NutriScan does not guess or fabricate missing nutrition facts. You can add verified label details to your offline catalog or photograph the nutrition table for offline OCR.
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const code = unknownBarcode;
                  setUnknownBarcode(null);
                  setAddModalBarcode(code);
                }}
                className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Add Product to Local Database</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnknownBarcode(null);
                  navigate('/scan', { state: { mode: 'photo' } });
                }}
                className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Scan Label via Offline OCR</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {addModalBarcode !== null && (
        <AddProductModal
          initialBarcode={addModalBarcode}
          onClose={() => setAddModalBarcode(null)}
          onSaved={(savedScan) => {
            setAddModalBarcode(null);
            openReport(savedScan);
          }}
        />
      )}

      <main className="flex-1">
        <Routes>
          <Route
            path="/"
            element={
              <DashboardPage
                onOpenBarcodeScanner={() => setShowBarcodeModal(true)}
                onSelectScan={handleSelectScan}
                onOpenAdmin={Capacitor.isNativePlatform() ? undefined : () => navigate('/admin')}
              />
            }
          />
          <Route
            path="/scan"
            element={
              <ScannerPage
                onScanComplete={handleSelectScan}
                onOpenBarcodeScanner={() => setShowBarcodeModal(true)}
              />
            }
          />
          <Route
            path="/result"
            element={
              reportRef && state.scanId && !live && !restoredHere ?
                <p role="status" className="p-8 text-center">Loading report…</p> :
              <ResultPage
                key={reportRef}
                scan={currentScan}
                onBack={goBack}
                onScanUpdated={(updated) => {
                  if (updated.id!==state?.scanId) openReport(updated,true);
                  else setActive({ref:reportRef,scan:updated});
                }}
              />
            }
          />
          <Route
            path="/search"
            element={<SearchPage onSelectScan={handleSelectScan} />}
          />
          <Route
            path="/history"
            element={<HistoryPage onSelectScan={handleSelectScan} />}
          />
          <Route
            path="/saved"
            element={<HistoryPage onSelectScan={handleSelectScan} initialFilter="favorites" />}
          />
          <Route
            path="/profile"
            element={
              <ProfilePage
                onOpenAuth={() => {
                  setAuthNotice(null);
                  setShowAuthModal(true);
                }}
              />
            }
          />
          <Route
            path="/compare"
            element={<ComparePage onSelectScan={handleSelectScan} />}
          />
          <Route
            path="/admin"
            element={
              Capacitor.isNativePlatform() ? <Navigate to="/" replace /> : <AdminPage
                onExitAdmin={() => navigate('/')}
              />
            }
          />
          <Route
            path="/login"
            element={
              <AuthPage
                onSuccess={() => navigate('/')}
                onOpenAdmin={Capacitor.isNativePlatform() ? undefined : () => navigate('/admin')}
                noticeMessage={authNotice}
              />
            }
          />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/delete-account" element={<DeleteAccount />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Routes>
      </main>

      {/* Barcode Scanner Modal */}
      {showBarcodeModal && (
        <BarcodeScannerModal
          onScanBarcode={handleBarcodeScan}
          onClose={() => setShowBarcodeModal(false)}
          onFallbackToPhotos={() => {
            setShowBarcodeModal(false);
            navigate('/scan', { state: { mode: 'photo' } });
          }}
        />
      )}

      {/* Auth Screen Modal */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-50 dark:bg-slate-950">
          <button
            type="button"
            data-back-dismiss aria-label="Close sign-in modal"
            onClick={() => {
              setShowAuthModal(false);
              setAuthNotice(null);
            }}
            className="fixed top-4 right-4 z-50 w-11 h-11 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-900 rounded-full border border-slate-200 dark:border-slate-800 shadow-md flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
          <AuthPage
            onClose={() => {
              setShowAuthModal(false);
              setAuthNotice(null);
            }}
            onOpenAdmin={Capacitor.isNativePlatform() ? undefined : () => {
              setShowAuthModal(false);
              navigate('/admin');
            }}
            noticeMessage={authNotice}
          />
        </div>
      )}

      <BottomNav />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PWAProvider>
        <SpeechProvider>
          <AuthProvider>
            <BrowserRouter>
              <AppContent />
            </BrowserRouter>
          </AuthProvider>
        </SpeechProvider>
      </PWAProvider>
    </ThemeProvider>
  );
}
