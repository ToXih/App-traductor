import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeftRight,
  Copy,
  Check,
  Volume2,
  Mic,
  MicOff,
  Settings,
  Sparkles,
  Users,
  MessageSquare,
  Key,
  Trash2,
  Radio
} from "lucide-react";

interface TranslationResponse {
  original_text: string;
  translated_text: string;
  detected_lang?: string;
  provider_used: string;
}

interface MeetingEntry {
  id: string;
  timestamp: string;
  speaker: string;
  originalText: string;
  translatedText: string;
}

const LANGUAGES = [
  { code: "es", name: "Español", flag: "🇪🇸" },
  { code: "en", name: "Inglés", flag: "🇺🇸" },
  { code: "zh", name: "Chino (中文)", flag: "🇨🇳" },
];

export default function App() {
  const [mode, setMode] = useState<"normal" | "meeting">("normal");

  // Idiomas
  const [sourceLang, setSourceLang] = useState<string>("es");
  const [targetLang, setTargetLang] = useState<string>("en");

  // Modo Normal
  const [inputText, setInputText] = useState<string>("");
  const [outputText, setOutputText] = useState<string>("");
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);

  // Configuración de API / IA
  const [provider, setProvider] = useState<string>("mymemory");
  const [apiKey, setApiKey] = useState<string>("");
  const [showSettings, setShowSettings] = useState<boolean>(false);

  // Modo Reunión (Transcripción + Traducción continua)
  const [isMeetingActive, setIsMeetingActive] = useState<boolean>(false);
  const [liveTranscript, setLiveTranscript] = useState<string>("");
  const [meetingHistory, setMeetingHistory] = useState<MeetingEntry[]>([]);
  const recognitionRef = useRef<any>(null);
  const historyBottomRef = useRef<HTMLDivElement>(null);

  // Cargar configuración guardada
  useEffect(() => {
    const savedProvider = localStorage.getItem("traductor_provider");
    const savedKey = localStorage.getItem("traductor_key");
    if (savedProvider) setProvider(savedProvider);
    if (savedKey) setApiKey(savedKey);
  }, []);

  const saveSettings = (newProvider: string, newKey: string) => {
    setProvider(newProvider);
    setApiKey(newKey);
    localStorage.setItem("traductor_provider", newProvider);
    localStorage.setItem("traductor_key", newKey);
  };

  // Función genérica de traducción (con fallback a fetch directo en navegador si Tauri invoke no está disponible)
  const performTranslation = async (text: string, context?: string): Promise<string> => {
    if (!text.trim()) return "";

    try {
      // 1. Intento por Tauri IPC (Rust nativo)
      const res = await invoke<TranslationResponse>("translate", {
        request: {
          text,
          source_lang: sourceLang,
          target_lang: targetLang,
          provider: provider,
          api_key: apiKey ? apiKey : null,
          context: context || (mode === "meeting" ? "Reunión de negocios en tiempo real" : undefined),
        },
      });
      return res.translated_text;
    } catch {
      // 2. Fallback navegador web para desarrollo: MyMemory directo
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${sourceLang}|${targetLang}`
      );
      const json = await res.json();
      return json.responseData?.translatedText || "Error en traducción";
    }
  };

  // Traducción modo normal
  const handleTranslate = async () => {
    if (!inputText.trim()) return;
    setIsLoading(true);
    try {
      const result = await performTranslation(inputText);
      setOutputText(result);
    } catch {
      setOutputText("Error al realizar la traducción.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwap = () => {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    if (mode === "normal") {
      setInputText(outputText);
      setOutputText(inputText);
    }
  };

  // Control del micrófono para Modo Reunión (Web Speech API nativa de Android Chrome / WebView)
  const toggleMeetingRecording = () => {
    if (isMeetingActive) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      setIsMeetingActive(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("El reconocimiento por voz no está disponible en este navegador/dispositivo.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;

    // Código de idioma para el reconocimiento
    const langMap: Record<string, string> = {
      es: "es-ES",
      en: "en-US",
      zh: "zh-CN",
    };
    recognition.lang = langMap[sourceLang] || "es-ES";

    recognition.onresult = async (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const transcriptSegment = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          const phrase = transcriptSegment.trim();
          if (phrase) {
            setLiveTranscript("");
            // Traducir frase detectada
            const translated = await performTranslation(phrase, "Transcripción de reunión en tiempo real");
            const newEntry: MeetingEntry = {
              id: Date.now().toString(),
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
              speaker: sourceLang === "es" ? "Participante (ES)" : sourceLang === "zh" ? "Participante (ZH)" : "Participante (EN)",
              originalText: phrase,
              translatedText: translated,
            };
            setMeetingHistory((prev) => [...prev, newEntry]);
            setTimeout(() => historyBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
          }
        } else {
          interim += transcriptSegment;
        }
      }
      setLiveTranscript(interim);
    };

    recognition.onerror = (event: any) => {
      console.error("Speech Recognition Error:", event.error);
    };

    recognition.onend = () => {
      if (isMeetingActive) {
        // Mantener viva la escucha continua durante la reunión
        try {
          recognition.start();
        } catch {}
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsMeetingActive(true);
  };

  const handleSpeech = (text: string, lang: string) => {
    if (!text || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap: Record<string, string> = { es: "es-ES", en: "en-US", zh: "zh-CN" };
    utterance.lang = langMap[lang] || "es-ES";
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between max-w-md mx-auto p-4 select-none">
      {/* Header con cambio de modo */}
      <header className="flex flex-col gap-3 pb-3 border-b border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h1 className="font-bold text-base tracking-tight text-white flex items-center gap-1.5">
              WorkTranslator
              <span className="text-[10px] bg-indigo-500/20 text-indigo-300 px-1.5 py-0.5 rounded border border-indigo-400/30">
                Rust IA
              </span>
            </h1>
          </div>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
            title="Configuración de IA y Proveedores"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de Modo: Normal vs Reunión */}
        <div className="grid grid-cols-2 gap-2 bg-slate-900/90 p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => setMode("normal")}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
              mode === "normal"
                ? "bg-indigo-600 text-white shadow-md"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Modo Normal
          </button>
          <button
            onClick={() => setMode("meeting")}
            className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold transition-all ${
              mode === "meeting"
                ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/20"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Modo Reunión
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
          </button>
        </div>
      </header>

      {/* Modal / Panel de configuración de IA */}
      {showSettings && (
        <div className="my-3 p-3 bg-slate-900 border border-slate-700/80 rounded-2xl flex flex-col gap-2.5 text-xs">
          <div className="flex items-center justify-between text-indigo-400 font-semibold">
            <span className="flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5" /> Motor de IA / API
            </span>
            <button onClick={() => setShowSettings(false)} className="text-slate-400 hover:text-white">✕</button>
          </div>
          <div>
            <label className="text-[10px] text-slate-400 block mb-1">PROVEEDOR</label>
            <select
              value={provider}
              onChange={(e) => saveSettings(e.target.value, apiKey)}
              className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-white outline-none"
            >
              <option value="mymemory">MyMemory (Gratuito sin API Key)</option>
              <option value="gemini">Google Gemini 1.5 Flash (IA)</option>
              <option value="openai">OpenAI GPT-4o-mini (IA)</option>
              <option value="deepl">DeepL API (Empresarial)</option>
            </select>
          </div>
          {provider !== "mymemory" && (
            <div>
              <label className="text-[10px] text-slate-400 block mb-1">API KEY DE {provider.toUpperCase()}</label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => saveSettings(provider, e.target.value)}
                placeholder={`Pega tu API Key de ${provider}...`}
                className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2 text-white outline-none text-xs"
              />
            </div>
          )}
        </div>
      )}

      {/* Selectores de Idioma */}
      <div className="my-3 bg-slate-900/90 border border-slate-800 rounded-2xl p-2 flex items-center justify-between shadow-lg">
        <div className="flex-1">
          <label className="text-[10px] text-slate-400 px-2 block font-medium">HABLAN</label>
          <select
            value={sourceLang}
            onChange={(e) => setSourceLang(e.target.value)}
            className="w-full bg-transparent text-sm font-semibold text-slate-200 outline-none p-1 cursor-pointer"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                {lang.flag} {lang.name}
              </option>
            ))}
          </select>
        </div>

        <button
          onClick={handleSwap}
          className="p-2.5 mx-1 bg-slate-800 hover:bg-slate-700 active:scale-95 transition-all text-indigo-400 rounded-xl border border-slate-700"
        >
          <ArrowLeftRight className="w-4 h-4" />
        </button>

        <div className="flex-1 text-right">
          <label className="text-[10px] text-slate-400 px-2 block font-medium">TRADUCIR A</label>
          <select
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value)}
            className="w-full bg-transparent text-sm font-semibold text-indigo-300 outline-none p-1 cursor-pointer text-right"
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code} className="bg-slate-900 text-white">
                {lang.flag} {lang.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* CONTENIDO PRINCIPAL: CONDICIONADO POR MODO */}
      {mode === "normal" ? (
        /* MODO NORMAL */
        <main className="flex-1 flex flex-col gap-3">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-3 flex flex-col shadow-inner">
            <div className="flex justify-between items-center mb-1 text-xs text-slate-400">
              <span className="font-medium">Texto a traducir</span>
              {inputText && (
                <button onClick={() => setInputText("")} className="text-slate-500 hover:text-slate-300 text-[11px]">
                  Limpiar
                </button>
              )}
            </div>
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Escribe o pega texto de trabajo aquí..."
              className="w-full h-28 bg-transparent text-slate-100 placeholder-slate-500 outline-none resize-none text-sm leading-relaxed"
            />
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800/60">
              {inputText && (
                <button
                  onClick={() => handleSpeech(inputText, sourceLang)}
                  className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg"
                  title="Pronunciación"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <button
            onClick={handleTranslate}
            disabled={isLoading || !inputText.trim()}
            className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none rounded-xl font-medium text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/20 transition-all text-white"
          >
            {isLoading ? (
              <span className="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            {isLoading ? "Traduciendo..." : `Traducir (${provider.toUpperCase()})`}
          </button>

          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3 flex flex-col min-h-32 shadow-lg">
            <div className="flex justify-between items-center mb-1 text-xs text-slate-400">
              <span className="text-indigo-400 font-medium">Traducción</span>
              {outputText && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleSpeech(outputText, targetLang)}
                    className="p-1 text-slate-400 hover:text-white rounded"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(outputText);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="p-1 text-slate-400 hover:text-white rounded flex items-center gap-1 text-[11px]"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? "Copiado" : "Copiar"}
                  </button>
                </div>
              )}
            </div>
            <div className="w-full flex-1 text-slate-100 text-sm leading-relaxed overflow-y-auto max-h-40">
              {outputText ? (
                <p className="whitespace-pre-wrap">{outputText}</p>
              ) : (
                <p className="text-slate-600 italic">El resultado de la traducción aparecerá aquí...</p>
              )}
            </div>
          </div>
        </main>
      ) : (
        /* MODO REUNIÓN (TRANSMISIÓN EN TIEMPO REAL) */
        <main className="flex-1 flex flex-col gap-3 min-h-0">
          {/* Barra de control de grabación */}
          <div className="flex items-center justify-between p-3 rounded-2xl bg-slate-900 border border-slate-800">
            <div className="flex items-center gap-2">
              <div
                className={`w-3 h-3 rounded-full ${
                  isMeetingActive ? "bg-red-500 animate-ping" : "bg-slate-600"
                }`}
              />
              <span className="text-xs font-semibold">
                {isMeetingActive ? "Grabando y traduciendo reunión..." : "Micrófono en pausa"}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {meetingHistory.length > 0 && (
                <button
                  onClick={() => setMeetingHistory([])}
                  className="p-2 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800"
                  title="Limpiar acta de la reunión"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                onClick={toggleMeetingRecording}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-white transition-all ${
                  isMeetingActive
                    ? "bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-600/30"
                    : "bg-emerald-600 hover:bg-emerald-500 shadow-lg shadow-emerald-600/30"
                }`}
              >
                {isMeetingActive ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                {isMeetingActive ? "Detener" : "Iniciar Escucha"}
              </button>
            </div>
          </div>

          {/* Transcripción en vivo temporal */}
          {liveTranscript && (
            <div className="p-2.5 rounded-xl bg-indigo-950/40 border border-indigo-800/40 text-xs text-indigo-300 italic flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-indigo-400 animate-pulse" />
              <span>Detectando: "{liveTranscript}"</span>
            </div>
          )}

          {/* Historial en tiempo real de la reunión */}
          <div className="flex-1 bg-slate-900/80 border border-slate-800 rounded-2xl p-3 overflow-y-auto flex flex-col gap-2.5 max-h-96 shadow-inner">
            {meetingHistory.length === 0 ? (
              <div className="m-auto text-center p-6 text-slate-500 text-xs">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-30 text-indigo-400" />
                <p className="font-medium text-slate-400">Acta de Reunión Vacía</p>
                <p className="mt-1">Presiona "Iniciar Escucha" y coloca el móvil cerca de los oradores para ir traduciendo sus intervenciones al instante.</p>
              </div>
            ) : (
              meetingHistory.map((item) => (
                <div
                  key={item.id}
                  className="p-2.5 rounded-xl bg-slate-800/70 border border-slate-700/60 flex flex-col gap-1 text-xs"
                >
                  <div className="flex justify-between items-center text-[10px] text-slate-400 border-b border-slate-700/40 pb-1">
                    <span className="font-semibold text-indigo-300">{item.speaker}</span>
                    <span>{item.timestamp}</span>
                  </div>
                  <p className="text-slate-300 italic">{item.originalText}</p>
                  <div className="flex items-center justify-between pt-1">
                    <p className="text-emerald-300 font-medium">{item.translatedText}</p>
                    <button
                      onClick={() => handleSpeech(item.translatedText, targetLang)}
                      className="text-slate-400 hover:text-white p-1"
                    >
                      <Volume2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
            <div ref={historyBottomRef} />
          </div>
        </main>
      )}

      {/* Footer */}
      <footer className="mt-3 pt-2.5 border-t border-slate-900 flex justify-between items-center text-[11px] text-slate-500">
        <span className="flex items-center gap-1">
          {provider === "gemini" ? "✨ Gemini 1.5 Flash" : provider === "openai" ? "🤖 GPT-4o-mini" : provider === "deepl" ? "🌐 DeepL" : "⚡ MyMemory"}
        </span>
        <span>Rust Tauri v2 + WebSpeech</span>
      </footer>
    </div>
  );
}
