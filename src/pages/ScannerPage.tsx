import React, { useRef, useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { FOOD_CATEGORIES } from '../utils/catalogUtils';
import { CatalogProduct, FoodCategory, FoodScan, ScanMode } from '../types';
import {
  analyzeImageOfflineFirst,
  saveScanToFirestore,
} from '../services/scanService';
import type { OfflineImageAnalysisOutcome, ScanStage } from '../ml/onDeviceClassifier';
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
  const [categoryHint, setCategoryHint] = useState<FoodCategory | ''>('');
  const [userPrompt, setUserPrompt] = useState<string>('');
  const [stage,setStage]=useState<ScanStage>('barcode');
  const active=useRef<AbortController|null>(null);
  const preview=useRef<HTMLDivElement>(null);
  const steps={barcode:'Checking the barcode',package:'Recognizing the package',label:'Reading your label',catalog:'Matching products'};
  const [analyzing, setAnalyzing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (error) document.getElementById('scan-warning')?.scrollIntoView({block:'center'});
  }, [error]);
  const [mlOutcome, setMlOutcome] = useState<OfflineImageAnalysisOutcome | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(()=>{if(mlOutcome) resultRef.current?.scrollIntoView({block:'start'});},[mlOutcome]);
  const [showOcrText, setShowOcrText] = useState<boolean>(true);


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

  const cameraRequest = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const startCamera = async () => {
    const request = ++cameraRequest.current;
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      if (request !== cameraRequest.current || !videoRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        setCameraActive(true);
      }
    } catch (err: any) {
      if (request !== cameraRequest.current) return;
      console.warn('Camera access error:', err);
      setCameraError(t.cameraUnavailable);
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    ++cameraRequest.current;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  const capturePhoto = () => {
    if (active.current || !videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    if (!video.videoWidth || !video.videoHeight || video.readyState < 2) {
      setError('The camera is starting. Try again in a moment.');
      return;
    }
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    try {
      if (!ctx) throw Error();
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      setError(null);
      setSelectedImage(dataUrl);
      setMlOutcome(null);
      stopCamera();
      void runAnalysis(dataUrl);
    } catch {
      setError('Could not capture the photo. Please try again.');
    }
  };

  const readerRef = useRef<FileReader | null>(null);
  useEffect(() => () => readerRef.current?.abort(), [mode]);
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      e.target.value = '';
      readerRef.current?.abort();
      if (!file.size || file.size > 20 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/i.test(file.type)) {
        setError(t.fileSizeHint);
        return;
      }
      const reader = new FileReader();
      readerRef.current = reader;
      reader.onerror = () => setError('Could not read this photo. Try a different image.');
      reader.onload = () => {
        setError(null);
        setSelectedImage(reader.result as string);
        setMlOutcome(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const completeWithScan = async (scan: FoodScan, signal:AbortSignal) => {
    signal.throwIfAborted();
    const uid = userProfile?.uid || 'guest';
    const { id: _ignoreId, ...rest } = scan;
    const saved = await saveScanToFirestore({ ...rest, userId: uid }, uid);
    void updateUserStats(saved.healthScore >= 60).catch(()=>window.dispatchEvent(new Event('scan-sync-error')));
    if(!signal.aborted) onScanComplete(saved);
  };

  useEffect(()=>()=>{active.current?.abort();},[userProfile?.uid]);
  useEffect(()=>{
    if (analyzing) preview.current?.scrollIntoView({block:'center'});
  },[analyzing]);

  const withScan = async (initial:ScanStage,work:(signal:AbortSignal)=>Promise<void>)=>{
    if(active.current) return;
    const controller=new AbortController();
    active.current=controller;
    const finish=()=>{
      if(active.current!==controller) return;
      active.current=null;
      setAnalyzing(false);
    };
    const timer=window.setTimeout(()=>{
      controller.abort();
      setError('This scan took too long. Retry the photo or scan the barcode.');
    },75000);
    controller.signal.addEventListener('abort',()=>{
      window.clearTimeout(timer);
      finish();
    },{once:true});
    setStage(initial);
    setAnalyzing(true);
    setError(null);
    try {
      // Let the preview paint before starting image processing.
      await new Promise(resolve=>window.setTimeout(resolve,32));
      controller.signal.throwIfAborted();
      await work(controller.signal);
    } catch(err) {
      if(!controller.signal.aborted) setError(err instanceof Error ? err.message : t.analysisFailed);
    } finally {
      window.clearTimeout(timer);
      finish();
    }
  };

  const handleSelectCandidate = (product: CatalogProduct) =>
    withScan('catalog',async signal=>{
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
      await completeWithScan(scan,signal);
    });

  const runAnalysis = (photo:string) => withScan('barcode', async signal=>{
    setMlOutcome(null);
    const outcome=await analyzeImageOfflineFirst(photo,userProfile?.uid || 'guest',userPrompt,categoryHint || undefined,{
      signal, onStage:step=>{if(!signal.aborted) setStage(step);}
    });
    signal.throwIfAborted();
    if(outcome.scan) await completeWithScan(outcome.scan,signal);
    else setMlOutcome(outcome);
  });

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
              disabled={analyzing}
              onClick={() => {
                setMode('photo');
                setUserPrompt(''); setError(null); setSelectedImage(null);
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
              disabled={analyzing}
              onClick={() => {
                setMode('upload');
                setUserPrompt(''); setError(null); setSelectedImage(null);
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
              disabled={analyzing}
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
          <div id="scan-warning" role="alert" className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Camera / Preview Frame */}
          <div className="lg:col-span-7">
            <div ref={preview} className="camera-frame relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200/80 dark:border-slate-800 aspect-[4/3] lg:aspect-[16/10] flex items-center justify-center shadow-sm">
              {analyzing && (
                <div className="scan-light spectrum">
                  <i aria-hidden="true" /><b aria-hidden="true" />
                  <button type="button" data-back-dismiss onClick={()=>active.current?.abort()}>{t.cancel} <X size={15}/></button>
                  <div role="status" aria-live="polite">
                    <strong key={stage}>{steps[stage]}</strong>
                    <span aria-hidden="true">{Object.keys(steps).map(step=><em key={step} data-active={step===stage}/>)}</span>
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
                      disabled={analyzing}
                      onClick={() => {
                        setUserPrompt(''); setError(null); setSelectedImage(null);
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
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Action Controls & Analysis Drawer */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 shadow-sm">
              <label htmlFor="scan-category" className="block mb-2 text-sm font-bold">
                Category <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
              </label>
              <select id="scan-category" value={categoryHint} disabled={analyzing}
                onChange={event => {
                  setCategoryHint(event.target.value as FoodCategory | '');
                  setMlOutcome(null);
                  setError(null);
                }}
                aria-describedby="category-help"
                className="w-full min-w-0 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-base focus:ring-2 focus:ring-emerald-500">
                <option value="">Auto-detect</option>
                {FOOD_CATEGORIES.map(category => <option key={category} value={category}>{category}</option>)}
              </select>
              <p id="category-help" className="mt-2 text-xs text-slate-600 dark:text-slate-400">
                Choose a category to prioritize matching products when we read the label.
              </p>
            </div>
            {analyzing ? null : selectedImage ? (
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block mb-1.5">
                    {t.optionalNoteLabel}
                  </label>
                  <input
                    type="text"
                    placeholder={t.optionalNotePlaceholder}
                    value={userPrompt}
                    disabled={analyzing}
                    onChange={(e) => { setUserPrompt(e.target.value); setMlOutcome(null); setError(null); }}
                    className="w-full h-11 px-3.5 bg-slate-50 dark:bg-[#0D1320] border border-slate-200 dark:border-slate-800 rounded-xl text-[15px] sm:text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={() => {
                      setUserPrompt(''); setError(null); setSelectedImage(null);
                      setMlOutcome(null);
                    }}
                    className="flex-1 h-11 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold text-xs rounded-xl transition-colors"
                  >
                    {t.retakePhoto}
                  </button>
                  <button
                    type="button"
                    onClick={()=>void runAnalysis(selectedImage)}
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
            {!analyzing && mlOutcome && !mlOutcome.scan && (
              <div ref={resultRef} role="status" className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#111827] border border-amber-300 dark:border-amber-600/50 shadow-sm space-y-3.5">
                {mlOutcome.suggestedName && <div>
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">Possible match</p>
                  <h2 className="text-lg font-bold">{mlOutcome.suggestedName}</h2>
                </div>}
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4" /> Check the product before saving
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {mlOutcome.mlSummary.modelUsed} · {mlOutcome.mlSummary.inferenceTimeMs} ms
                  </p>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0D1320] space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-600 dark:text-slate-400">{categoryHint ? 'Selected category' : 'Predicted Category'}</span>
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
                    {mlOutcome.needsMoreInfoReason || mlOutcome.mlSummary.honestNote}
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
                          disabled={analyzing}
                          onClick={() => void handleSelectCandidate(cand)}
                          className="w-full p-3 hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 flex items-center justify-between text-left transition-colors min-h-[48px]"
                        >
                          <div className="min-w-0 pr-2">
                            <p className="text-sm font-bold text-slate-900 dark:text-white break-words">
                              {cand.productName}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                              {cand.netQuantity && !cand.productName.includes(cand.netQuantity) ? cand.netQuantity+' · ' : ''}
                              {cand.brand} · {cand.category}
                              {cand.barcode && <span className="block font-mono mt-1">{cand.barcode}</span>}
                            </p>
                          </div>
                          <ChevronRight className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {!mlOutcome.ocrRawText && <p className="text-sm">
                  No clear text detected. Try a close-up of the label in even light, or type the product name in the note above and analyze again.
                </p>}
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
                      <ol className="divide-y divide-slate-200 dark:divide-slate-700 text-sm">
                        {(mlOutcome.lines ?? mlOutcome.ocrRawText.split('\n').map(text=>({text,confidence:100}))).map((line,i)=>(
                          <li key={i} className="flex gap-3 py-2 items-baseline">
                            <span className="text-xs text-slate-500 tabular-nums">{i+1}</span>
                            <span className="min-w-0 flex-1 break-words whitespace-pre-wrap">{line.text}</span>
                            {line.confidence<85 && <small className="text-amber-700 dark:text-amber-300">Check text</small>}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={analyzing}
                    onClick={onOpenBarcodeScanner}
                    className="flex-1 h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Barcode className="w-4 h-4" />
                    <span>Scan Barcode</span>
                  </button>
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
                  {t.instantFoodDesc}
                </p>
              </div>
              <button
                type="button"
                disabled={analyzing}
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
