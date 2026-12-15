import React, { useRef, useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { CatalogProduct, FoodScan, ScanMode } from '../types';
import {
  analyzeImageOfflineFirst,
  analyzeImageWithAI,
  saveScanToFirestore,
} from '../services/scanService';
import { OfflineImageAnalysisOutcome } from '../ml/onDeviceClassifier';
import { buildOfflineScanFromProduct } from '../engine/productToScanConverter';
import { getStoredAllergyPreferences, getStoredDietaryPreferences } from '../utils/userPreferences';
import {
  Camera,
  Barcode,
  AlertCircle,
  X,
  FileImage,
  Cpu,
  ChevronRight,
  FileText,
  Globe,
  Loader2,
} from 'lucide-react';

interface ScannerPageProps {
  onScanComplete: (scan: FoodScan) => void;
  onOpenBarcodeScanner: () => void;
}

export const ScannerPage: React.FC<ScannerPageProps> = ({
  onScanComplete,
  onOpenBarcodeScanner,
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { userProfile, updateUserStats } = useAuth();
  const { t } = useTheme();

  const initialMode: ScanMode = location.state?.mode || 'photo';
  const [mode, setMode] = useState<ScanMode>(initialMode);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [userPrompt, setUserPrompt] = useState<string>('');
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [mlOutcome, setMlOutcome] = useState<OfflineImageAnalysisOutcome | null>(null);
  const [showOcrText, setShowOcrText] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'photo' && !selectedImage) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [mode, selectedImage]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setCameraActive(true);
      }
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setCameraError(t.cameraUnavailable);
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setSelectedImage(dataUrl);
      setMlOutcome(null);
      stopCamera();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        setSelectedImage(reader.result as string);
        setMlOutcome(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const completeWithScan = async (scan: FoodScan) => {
    const uid = userProfile?.uid || 'guest';
    const { id: _ignoreId, ...rest } = scan;
    const saved = await saveScanToFirestore({ ...rest, userId: uid }, uid);
    await updateUserStats(saved.healthScore >= 60);
    onScanComplete(saved);
    navigate('/result');
  };

  const handleSelectCandidate = async (product: CatalogProduct) => {
    setAnalyzing(true);
    setError(null);
    try {
      const uid = userProfile?.uid || 'guest';
      const scan = buildOfflineScanFromProduct(product, {
        userId: uid,
        userAllergies: getStoredAllergyPreferences(),
        dietaryPreferences: getStoredDietaryPreferences(),
        analysisSource: 'offline_ml',
        imageOverride: selectedImage || undefined,
      });
      if (mlOutcome?.mlSummary) {
        scan.mlPrediction = {
          ...mlOutcome.mlSummary,
          matchedProductId: product.id,
          honestNote: `User confirmed local candidate match (${product.productName}) after on-device classification.`,
        };
      }
      await completeWithScan(scan);
    } catch (err: any) {
      setError(err?.message || t.analysisFailed);
    } finally {
      setAnalyzing(false);
    }
  };

  const runAnalysis = async () => {
    if (!selectedImage) return;
    setAnalyzing(true);
    setError(null);
    setMlOutcome(null);

    try {
      const uid = userProfile?.uid || 'guest';
      const outcome = await analyzeImageOfflineFirst(selectedImage, uid, userPrompt);

      if (outcome.scan) {
        await completeWithScan(outcome.scan);
        return;
      }

      setMlOutcome(outcome);
    } catch (err: any) {
      console.error('Analysis error:', err);
      setError(err.message || t.analysisFailed);
    } finally {
      setAnalyzing(false);
    }
  };

  const runCloudFallback = async () => {
    if (!selectedImage) return;
    setAnalyzing(true);
    setError(null);
    try {
      const uid = userProfile?.uid || 'guest';
      const searchHint =
        (userPrompt || '').trim() ||
        (mlOutcome?.ocrRawText || '').split(/\s+/).slice(0, 4).join(' ').trim();
      if (searchHint && searchHint.length >= 2) {
        const { searchProductsOfflineFirst, analyzeBarcodeOfflineFirst } = await import(
          '../services/scanService'
        );
        const hits = await searchProductsOfflineFirst(searchHint, 'All');
        const remoteWithCode = hits.find((h) => h.isRemote && h.barcode);
        if (hits[0]?.catalogProduct) {
          const scan = buildOfflineScanFromProduct(hits[0].catalogProduct, {
            userId: uid,
            userAllergies: getStoredAllergyPreferences(),
            dietaryPreferences: getStoredDietaryPreferences(),
            analysisSource: 'local_database',
            imageOverride: selectedImage,
          });
          await completeWithScan(scan);
          return;
        }
        if (remoteWithCode?.barcode) {
          const lookedUp = await analyzeBarcodeOfflineFirst(remoteWithCode.barcode, uid);
          if (lookedUp.found && lookedUp.data) {
            await completeWithScan({ ...lookedUp.data, imageUrl: selectedImage });
            return;
          }
        }
      }

      const aiData = await analyzeImageWithAI(selectedImage, 'image/jpeg', userPrompt);
      const scanPayload: Omit<FoodScan, 'id'> = {
        userId: uid,
        productName: aiData.productName || 'Scanned Food Product',
        brand: aiData.brand || 'Unknown',
        healthScore: aiData.healthScore ?? 65,
        grade: aiData.grade || 'B',
        riskLevel: aiData.riskLevel || 'Healthy',
        calories: aiData.calories || 'Not listed',
        protein: aiData.protein || 'Not listed',
        fat: aiData.fat || 'Not listed',
        sugar: aiData.sugar || 'Not listed',
        salt: aiData.salt || 'Not listed',
        fiber: aiData.fiber || 'Not listed',
        carbohydrates: aiData.carbohydrates || 'Not listed',
        servingSize: aiData.servingSize || '100g',
        ingredients: aiData.ingredients || [],
        artificialColors: aiData.artificialColors || [],
        preservatives: aiData.preservatives || [],
        artificialSweeteners: aiData.artificialSweeteners || [],
        additives: aiData.additives || [],
        allergens: aiData.allergens || [],
        suitability: aiData.suitability || {
          forChildren: true,
          childrenNotes: '',
          forDiabetics: false,
          diabeticNotes: '',
          forPregnant: true,
          pregnantNotes: '',
          forElderly: true,
          elderlyNotes: '',
          forGym: true,
          gymNotes: '',
        },
        goodPoints: aiData.goodPoints || [],
        badPoints: aiData.badPoints || [],
        warnings: aiData.warnings || [],
        benefits: aiData.benefits || [],
        dailyAdvice: aiData.dailyAdvice || '',
        alternatives: aiData.alternatives || [],
        summary: aiData.summary || 'Nutritional analysis complete.',
        imageUrl: selectedImage,
        createdAt: new Date().toISOString(),
        isFavorite: false,
        analysisSource: 'cloud_ai',
      };
      const saved = await saveScanToFirestore(scanPayload, uid);
      await updateUserStats(saved.healthScore >= 60);
      onScanComplete(saved);
      navigate('/result');
    } catch (err: any) {
      setError(err?.message || t.analysisFailed);
    } finally {
      setAnalyzing(false);
    }
  };

  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

  return (
    <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#090D16] text-slate-900 dark:text-slate-100 pb-28 md:pb-12 transition-colors">
      {/* Header & Clean Mode Switcher */}
      <div className="bg-white dark:bg-[#0D1320] border-b border-slate-200/80 dark:border-slate-800/80 py-4">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-extrabold font-['Outfit'] text-slate-900 dark:text-white tracking-tight">
              {t.aiFoodScanner}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scan barcode or photograph the ingredients &amp; nutrition label offline
            </p>
          </div>

          <div className="grid grid-cols-3 sm:inline-flex rounded-xl bg-slate-100 dark:bg-[#111827] p-1 border border-slate-200/80 dark:border-slate-800 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => {
                setMode('photo');
                setSelectedImage(null);
                setMlOutcome(null);
              }}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'photo'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.camera}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('upload');
                setSelectedImage(null);
                setMlOutcome(null);
              }}
              className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'upload'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {t.upload}
            </button>
            <button
              type="button"
              onClick={onOpenBarcodeScanner}
              className="min-h-[40px] px-3 py-2 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center justify-center gap-1.5"
            >
              <Barcode className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{t.barcode}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
        {error && (
          <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Camera / Preview Frame */}
          <div className="lg:col-span-7">
            <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-slate-800 aspect-[4/3] lg:aspect-[16/10] flex items-center justify-center shadow-sm">
              {analyzing && (
                <div className="absolute inset-0 z-20 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <Loader2 className="w-10 h-10 text-emerald-400 animate-spin" />
                  <div>
                    <h4 className="text-base font-bold text-white font-['Outfit']">
                      Analyzing Label Offline
                    </h4>
                    <p className="text-xs text-slate-300 mt-1">{t.analyzingDetails}</p>
                  </div>
                </div>
              )}

              {selectedImage ? (
                <div className="relative w-full h-full">
                  <img
                    src={selectedImage}
                    alt="Captured food packaging"
                    className="w-full h-full object-contain bg-slate-950"
                  />
                  {!analyzing && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedImage(null);
                        setMlOutcome(null);
                      }}
                      aria-label="Clear image"
                      className="absolute top-3 right-3 p-2.5 bg-slate-950/80 text-white rounded-full hover:bg-slate-900 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : mode === 'photo' ? (
                cameraError ? (
                  <div className="p-8 text-center space-y-3 bg-white dark:bg-[#111827] w-full h-full flex flex-col items-center justify-center">
                    <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center">
                      <Camera className="w-6 h-6" />
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-xs">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={() => setMode('upload')}
                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-colors"
                    >
                      {t.switchToUpload}
                    </button>
                  </div>
                ) : (
                  <div className="relative w-full h-full flex items-center justify-center bg-slate-950">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                    <canvas ref={canvasRef} className="hidden" />

                    {/* Realistic Corner-Bracket Viewfinder */}
                    <div className="absolute inset-8 sm:inset-12 pointer-events-none">
                      <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-emerald-400 rounded-tl-lg" />
                      <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-emerald-400 rounded-tr-lg" />
                      <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-emerald-400 rounded-bl-lg" />
                      <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-emerald-400 rounded-br-lg" />
                    </div>
                    <span className="absolute bottom-4 bg-slate-950/75 text-[11px] font-medium text-white px-3 py-1 rounded-lg pointer-events-none">
                      {t.alignFoodLabel}
                    </span>
                  </div>
                )
              ) : (
                <label className="w-full h-full flex flex-col items-center justify-center p-6 border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-emerald-500 rounded-2xl cursor-pointer bg-white dark:bg-[#111827] transition-colors group">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 group-hover:text-emerald-600 flex items-center justify-center mb-3 transition-colors">
                    <FileImage className="w-6 h-6" />
                  </div>
                  <span className="text-sm font-bold text-slate-900 dark:text-white">{t.tapToUpload}</span>
                  <span className="text-xs text-slate-500 mt-1">{t.fileSizeHint}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Action Controls & Analysis Drawer */}
          <div className="lg:col-span-5 space-y-4">
            {selectedImage ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    {t.optionalNoteLabel}
                  </label>
                  <input
                    type="text"
                    placeholder={t.optionalNotePlaceholder}
                    value={userPrompt}
                    onChange={(e) => setUserPrompt(e.target.value)}
                    className="w-full h-11 px-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedImage(null);
                      setMlOutcome(null);
                    }}
                    className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl transition-colors"
                  >
                    {t.retakePhoto}
                  </button>
                  <button
                    type="button"
                    onClick={runAnalysis}
                    disabled={analyzing}
                    className="flex-1 h-11 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Cpu className="w-4 h-4" />
                    <span>Analyze Offline</span>
                  </button>
                </div>
              </div>
            ) : mode === 'photo' && cameraActive ? (
              <button
                type="button"
                onClick={capturePhoto}
                className="w-full h-12 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm rounded-xl shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-all"
              >
                <Camera className="w-5 h-5" />
                <span>{t.snapFoodPhoto}</span>
              </button>
            ) : null}

            {/* ML / OCR Candidate Selector */}
            {mlOutcome && !mlOutcome.scan && (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-amber-300 dark:border-amber-600/50 shadow-sm space-y-3.5">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4" /> On-Device ML &amp; OCR Match
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {mlOutcome.mlSummary.modelUsed} · {mlOutcome.mlSummary.inferenceTimeMs} ms
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">Predicted Category</span>
                    <span className="font-bold text-slate-900 dark:text-white">
                      {mlOutcome.mlSummary.predictedCategory || 'Uncertain'}
                      {mlOutcome.mlSummary.categoryConfidence > 0
                        ? ` (${Math.round(mlOutcome.mlSummary.categoryConfidence * 100)}%)`
                        : ''}
                    </span>
                  </div>

                  {mlOutcome.mlSummary.topCategories.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      {mlOutcome.mlSummary.topCategories.map((cat) => (
                        <div key={cat.category} className="space-y-0.5">
                          <div className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400">
                            <span>{cat.category}</span>
                            <span className="tabular-nums font-semibold">
                              {Math.round(cat.confidence * 100)}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${Math.max(8, Math.round(cat.confidence * 100))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="pt-1.5 border-t border-slate-200 dark:border-slate-800 text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                    {mlOutcome.mlSummary.honestNote}
                  </p>
                </div>

                {mlOutcome.candidateProducts.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                      Closest Local Catalog Matches
                    </span>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-56 overflow-y-auto">
                      {mlOutcome.candidateProducts.map((cand) => (
                        <button
                          key={cand.id}
                          type="button"
                          onClick={() => void handleSelectCandidate(cand)}
                          className="w-full p-3 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 flex items-center justify-between text-left transition-colors min-h-[48px]"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {cand.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {cand.brand} · {cand.category}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {mlOutcome.ocrRawText && (
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      onClick={() => setShowOcrText(!showOcrText)}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 hover:underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{showOcrText ? 'Hide Extracted OCR Text' : 'View Extracted OCR Text'}</span>
                    </button>
                    {showOcrText && (
                      <pre className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400 whitespace-pre-wrap max-h-28 overflow-y-auto font-mono">
                        {mlOutcome.ocrRawText}
                      </pre>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onOpenBarcodeScanner}
                    className="flex-1 h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Barcode className="w-4 h-4" />
                    <span>Scan Barcode</span>
                  </button>
                  {isOnline && (
                    <button
                      type="button"
                      onClick={() => void runCloudFallback()}
                      disabled={analyzing}
                      className="flex-1 h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Globe className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      <span>Online Fallback</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Quick Barcode Shortcut */}
            <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-3">
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white font-['Outfit']">
                  Prefer instant barcode scanning?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Scan any packaged food barcode for instant lookup from the 50,200+ offline database.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenBarcodeScanner}
                className="w-full h-11 px-4 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors"
              >
                <Barcode className="w-4 h-4 text-emerald-400" />
                <span>{t.scanProductBarcode}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
