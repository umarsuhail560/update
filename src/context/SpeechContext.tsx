import { Capacitor } from '@capacitor/core';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { useTheme } from './ThemeContext';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { FoodScan } from '../types';
import { LANGUAGE_META, SupportedLanguage, Translations, translateRiskLevel } from '../i18n/translations';

export interface AIVoiceOption {
  id: string;
  name: string;
  label: string;
}

export const AUTO_VOICES: AIVoiceOption[] = [
  {id:'auto',name:'Auto',label:'Auto'}
];

interface SpeechContextType {
  selectedVoiceId: string;
  setSelectedVoiceId: (id: string) => void;
  speechRate: number;
  setSpeechRate: (rate: number) => void;
  deviceVoices: SpeechSynthesisVoice[];
  isSpeaking: boolean;
  isLoadingAudio: boolean;
  speak: (text: string, language: SupportedLanguage) => Promise<void>;
  stop: () => void;
  buildScanNarration: (scan: FoodScan, language: SupportedLanguage, t: Translations) => string;
}

const SpeechContext = createContext<SpeechContextType | undefined>(undefined);

const VOICE_STORAGE_KEY = 'nutriscan_voice_id';
const RATE_STORAGE_KEY = 'nutriscan_voice_rate';

export const SpeechProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [selectedVoiceId, setSelectedVoiceIdState] = useState<string>(() => {
    const saved = localStorage.getItem(VOICE_STORAGE_KEY);
    return saved?.startsWith('browser:') ? saved : 'auto';
  });
  const [speechRate, setSpeechRateState] = useState<number>(() => {
    const raw = localStorage.getItem(RATE_STORAGE_KEY);
    const num = raw ? parseFloat(raw) : 1.0;
    return [0.8, 1.0, 1.15].includes(num) ? num : 1.0;
  });
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState<boolean>(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);

  const {language: currentLanguage} = useTheme();
  const native = Capacitor.isNativePlatform();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speechSessionRef = useRef<number>(0);

  useEffect(() => {
    if (native) {
      void TextToSpeech.getSupportedVoices().then(({voices}) => {
        setDeviceVoices(voices.map((v,i)=>({...v, voiceURI:String(i)})).filter(v=>v.localService));
      }).catch(()=>setDeviceVoices([]));
      return;
    }
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setDeviceVoices(list.filter(v=>v.localService));
    };

    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
    };
  }, []);

  const setSelectedVoiceId = (id: string) => {
    setSelectedVoiceIdState(id);
    localStorage.setItem(VOICE_STORAGE_KEY, id);
  };

  const setSpeechRate = (rate: number) => {
    setSpeechRateState(rate);
    localStorage.setItem(RATE_STORAGE_KEY, String(rate));
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const stop = () => {
    speechSessionRef.current += 1;
    if(native) void TextToSpeech.stop().catch(()=>{});
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setIsLoadingAudio(false);
  };

  const speakWithBrowser = (text: string, language: SupportedLanguage, voiceURI?: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsSpeaking(false);
      return;
    }

    const sessionId = ++speechSessionRef.current;
    window.speechSynthesis.cancel();

    const langCode = LANGUAGE_META[language]?.code || 'en';
    const voices = deviceVoices;
    const chosenVoice =
      (voiceURI ? voices.find((v) => v.voiceURI === voiceURI && v.lang.toLowerCase().startsWith(langCode)) : undefined) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(langCode));

    // Split into sentences so Chrome does not truncate long utterances
    const sentences = text
      .split(/(?<=[.!?।؟])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (sentences.length === 0) {
      setIsSpeaking(false);
      return;
    }

    setIsSpeaking(true);
    let idx = 0;

    const speakNext = () => {
      if (speechSessionRef.current !== sessionId) return;
      if (idx >= sentences.length) {
        setIsSpeaking(false);
        return;
      }
      const utter = new SpeechSynthesisUtterance(sentences[idx]);
      if (chosenVoice) {
        utter.voice = chosenVoice;
        utter.lang = chosenVoice.lang;
      } else {
        utter.lang = langCode;
      }
      utter.rate = speechRate;
      utter.onend = () => {
        idx += 1;
        speakNext();
      };
      utter.onerror = () => {
        if (speechSessionRef.current === sessionId) {
          setIsSpeaking(false);
        }
      };
      window.speechSynthesis.speak(utter);
    };

    speakNext();
  };

  const speak = async (text: string, language: SupportedLanguage) => {
    if (!text.trim()) return;
    stop();

    const session = ++speechSessionRef.current;
    const code = LANGUAGE_META[language].code.toLowerCase().split('-')[0];
    const matching = deviceVoices.filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===code);
    const voice = matching.find(v=>'browser:'+v.voiceURI === selectedVoiceId) || matching[0];
    if (!native) {
      speakWithBrowser(text,language,voice?.voiceURI);
      return;
    }
    setIsSpeaking(true);
    try {
      if (!voice) throw new Error('Missing language');
      await TextToSpeech.speak({text,lang:voice.lang,voice:Number(voice.voiceURI),rate:speechRate});
    } catch {
      if (session === speechSessionRef.current) window.alert('Install an offline text-to-speech voice for '+language+' in Android settings.');
    } finally {
      if (session === speechSessionRef.current) setIsSpeaking(false);
    }
  };

  useEffect(()=>{
    stop();
    const code = LANGUAGE_META[currentLanguage].code.split('-')[0];
    if (deviceVoices.length && !deviceVoices.some(v=>'browser:'+v.voiceURI===selectedVoiceId && v.lang.startsWith(code))) {
      setSelectedVoiceId('auto');
    }
  },[currentLanguage,deviceVoices]);

  useEffect(() => {
    return () => {
      stop();
    };
  }, []);

  const buildScanNarration = (scan: FoodScan, language: SupportedLanguage, t: Translations): string => {
    const riskText = translateRiskLevel(scan.riskLevel, t);
    const brandPart = scan.brand && scan.brand !== 'Unknown' ? scan.brand : '';
    const serving = scan.servingSize || '100g';
    const warningsText = scan.warnings && scan.warnings.length > 0 ? scan.warnings.join('. ') : '';
    const elderlySuitability = scan.suitability?.forElderly
      ? scan.suitability.elderlyNotes
      : scan.suitability?.elderlyNotes;
    const diabeticSuitability = scan.suitability?.diabeticNotes || '';

    switch (language) {
      case 'Spanish':
        return [
          `Resultado de análisis para ${scan.productName}${brandPart ? ` de ${brandPart}` : ''}.`,
          `Obtuvo una puntuación de salud de ${scan.healthScore} sobre 100, calificación ${scan.grade}, clasificado como ${riskText}.`,
          `Por cada ${serving}, contiene ${scan.calories} de calorías, ${scan.protein} de proteína, ${scan.sugar} de azúcar, ${scan.fat} de grasa y ${scan.salt} de sal.`,
        ]
          .filter(Boolean)
          .join(' ');

      case 'French':
        return [
          `Voici l'analyse santé pour ${scan.productName}${brandPart ? ` de ${brandPart}` : ''}.`,
          `Ce produit obtient un score de ${scan.healthScore} sur 100, note ${scan.grade}, niveau ${riskText}.`,
          `Pour ${serving}, il contient ${scan.calories} de calories, ${scan.protein} de protéines, ${scan.sugar} de sucre, ${scan.fat} de lipides et ${scan.salt} de sel.`,
        ]
          .filter(Boolean)
          .join(' ');

      case 'German':
        return [
          `Hier ist das Gesundheitsergebnis für ${scan.productName}${brandPart ? ` von ${brandPart}` : ''}.`,
          `Das Produkt erreicht ${scan.healthScore} von 100 Punkten, Note ${scan.grade}, Bewertung: ${riskText}.`,
          `Pro ${serving} enthält es ${scan.calories} Kalorien, ${scan.protein} Eiweiß, ${scan.sugar} Zucker, ${scan.fat} Fett und ${scan.salt} Salz.`,
        ]
          .filter(Boolean)
          .join(' ');

      case 'Hindi':
        return [
          `${scan.productName}${brandPart ? ` (${brandPart})` : ''} का स्वास्थ्य विश्लेषण यहाँ है।`,
          `इसका हेल्थ स्कोर 100 में से ${scan.healthScore} है, ग्रेड ${scan.grade}, और श्रेणी ${riskText} है।`,
          `प्रति ${serving} में ${scan.calories} कैलोरी, ${scan.protein} प्रोटीन, ${scan.sugar} चीनी, ${scan.fat} वसा और ${scan.salt} नमक है।`,
        ]
          .filter(Boolean)
          .join(' ');

      case 'Arabic':
        return [
          `إليك التحليل الصحي لمنتج ${scan.productName}${brandPart ? ` من ${brandPart}` : ''}.`,
          `حصل المنتج على درجة صحة ${scan.healthScore} من 100، بتقييم ${scan.grade}، ومستوى ${riskText}.`,
          `لكل ${serving}، يحتوي على ${scan.calories} سعرات حرارية، و${scan.protein} بروتين، و${scan.sugar} سكر، و${scan.fat} دهون، و${scan.salt} ملح.`,
        ]
          .filter(Boolean)
          .join(' ');

      default:
        return [
          `Here is the health result for ${scan.productName}${brandPart ? ` by ${brandPart}` : ''}.`,
          `It received a health score of ${scan.healthScore} out of 100, Grade ${scan.grade}, rated ${riskText}.`,
          scan.summary,
          `Per ${serving}, it contains ${scan.calories}, ${scan.protein} of protein, ${scan.sugar} of sugar, ${scan.fat} of fat, and ${scan.salt} of salt.`,
          warningsText ? `Important warnings: ${warningsText}.` : '',
          elderlySuitability ? `For older adults: ${elderlySuitability}.` : '',
          diabeticSuitability ? `For diabetics: ${diabeticSuitability}.` : '',
          scan.dailyAdvice || '',
        ]
          .filter(Boolean)
          .join(' ');
    }
  };

  return (
    <SpeechContext.Provider
      value={{
        selectedVoiceId,
        setSelectedVoiceId,
        speechRate,
        setSpeechRate,
        deviceVoices: deviceVoices.filter(v=>v.lang.toLowerCase().startsWith(LANGUAGE_META[currentLanguage].code.split('-')[0])),
        isSpeaking,
        isLoadingAudio,
        speak,
        stop,
        buildScanNarration,
      }}
    >
      {children}
    </SpeechContext.Provider>
  );
};

export const useSpeech = () => {
  const ctx = useContext(SpeechContext);
  if (!ctx) {
    throw new Error('useSpeech must be used within SpeechProvider');
  }
  return ctx;
};
