import { useState, useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  ArrowLeftRight,
  Copy,
  Check,
  Mic,
  MicOff,
  Settings,
  Sparkles,
  Users,
  MessageSquare,
  Key,
  Radio,
  Play,
  Languages,
  ChevronDown,
  Send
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

interface ChatMessage {
  id: string;
  side: "left" | "right"; // left: Persona A, right: Persona B
  lang: string;
  targetLang: string;
  originalText: string;
  translatedText: string;
  timestamp: string;
}

const LANGUAGES = [
  { code: "es", name: "Español", flag: "🇪🇸" },
  { code: "en", name: "Inglés", flag: "🇺🇸" },
  { code: "zh", name: "Chino (中文)", flag: "🇨🇳" },
];

export default function App() {
  const [mode, setMode] = useState<"normal" | "meeting" | "conversation">("conversation");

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

  // Modo Reunión
  const [isMeetingActive, setIsMeetingActive] = useState<boolean>(false);
  const [liveTranscript, setLiveTranscript] = useState<string>("");
  const [meetingHistory, setMeetingHistory] = useState<MeetingEntry[]>([]);
  const recognitionMeetingRef = useRef<any>(null);
  const historyBottomRef = useRef<HTMLDivElement>(null);

  // Modo Conversación (Estilo iOS Translate)
  const [conversationMessages, setConversationMessages] = useState<ChatMessage[]>([
    {
      id: "1",
      side: "right",
      lang: "en",
      targetLang: "es",
      originalText: "So where do you need it right now?",
      translatedText: "Entonces, ¿dónde lo necesitas ahora mismo?",
      timestamp: "17:55"
    },
    {
      id: "2",
      side: "left",
      lang: "es",
      targetLang: "en",
      originalText: "Lo que necesito ahora es que funcione para el trabajo.",
      translatedText: "What I need now is to work for my job.",
      timestamp: "17:56"
    }
  ]);
  const [activeSideInput, setActiveSideInput] = useState<"left" | "right" | null>(null);
  const [conversationInputText, setConversationInputText] = useState<string>("");
  const [isConvListening, setIsConvListening] = useState<boolean>(false);
  const [convListeningSide, setConvListeningSide] = useState<"left" | "right" | "auto">("auto");
  const recognitionConvRef = useRef<any>(null);
  const convBottomRef = useRef<HTMLDivElement>(null);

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

  // Traducción unificada (Tauri IPC con fallback directo para navegador)
  const performTranslation = async (text: string, fromLang: string, toLang: string, context?: string): Promise<string> => {
    if (!text.trim()) return "";

    try {
      const res = await invoke<TranslationResponse>("translate", {
        request: {
          text,
          source_lang: fromLang,
          target_lang: toLang,
          provider: provider,
          api_key: apiKey ? apiKey : null,
          context: context || (mode === "conversation" ? "Conversación cara a cara iOS" : undefined),
        },
      });
      return res.translated_text;
    } catch {
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${fromLang}|${toLang}`
      );
      const json = await res.json();
      return json.responseData?.translatedText || "Error en traducción";
    }
  };

  const handleTranslateNormal = async () => {
    if (!inputText.trim()) return;
    setIsLoading(true);
    try {
      const result = await performTranslation(inputText, sourceLang, targetLang);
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

  const handleSpeech = (text: string, lang: string) => {
    if (!text || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const langMap: Record<string, string> = { es: "es-ES", en: "en-US", zh: "zh-CN" };
    utterance.lang = langMap[lang] || "es-ES";
    window.speechSynthesis.speak(utterance);
  };

  // Enviar mensaje en Modo Conversación (ya sea por voz o texto manual)
  const addConversationMessage = async (text: string, side: "left" | "right") => {
    if (!text.trim()) return;
    const from = side === "left" ? sourceLang : targetLang;
    const to = side === "left" ? targetLang : sourceLang;

    const translated = await performTranslation(text, from, to, "Conversación bilingüe simultánea");

    const newMsg: ChatMessage = {
      id: Date.now().toString(),
      side,
      lang: from,
      targetLang: to,
      originalText: text,
      translatedText: translated,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setConversationMessages((prev) => [...prev, newMsg]);
    setConversationInputText("");
    setActiveSideInput(null);
    setTimeout(() => convBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 120);

    // Reproducir automáticamente la traducción por voz estilo iOS
    handleSpeech(translated, to);
  };

  // Reconocimiento por voz para Modo Conversación (Estilo botón circular iOS)
  const toggleConversationMic = (forcedSide?: "left" | "right") => {
    if (isConvListening) {
      if (recognitionConvRef.current) {
        recognitionConvRef.current.stop();
      }
      setIsConvListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("El reconocimiento por voz no está disponible en este dispositivo.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;

    const chosenSide = forcedSide || (convListeningSide === "right" ? "right" : "left");
    const langToListen = chosenSide === "left" ? sourceLang : targetLang;
    const langMap: Record<string, string> = { es: "es-ES", en: "en-US", zh: "zh-CN" };
    recognition.lang = langMap[langToListen] || "es-ES";

    recognition.onresult = async (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        await addConversationMessage(transcript, chosenSide);
      }
    };

    recognition.onerror = (e: any) => {
      console.error("Mic error:", e);
      setIsConvListening(false);
    };

    recognition.onend = () => {
      setIsConvListening(false);
    };

    recognitionConvRef.current = recognition;
    recognition.start();
    setIsConvListening(true);
  };

  // Modo Reunión
  const toggleMeetingRecording = () => {
    if (isMeetingActive) {
      if (recognitionMeetingRef.current) recognitionMeetingRef.current.stop();
      setIsMeetingActive(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Reconocimiento de voz no soportado.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    const langMap: Record<string, string> = { es: "es-ES", en: "en-US", zh: "zh-CN" };
    recognition.lang = langMap[sourceLang] || "es-ES";

    recognition.onresult = async (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const textSegment = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          const phrase = textSegment.trim();
          if (phrase) {
            setLiveTranscript("");
            const translated = await performTranslation(phrase, sourceLang, targetLang, "Reunión de trabajo");
            const newEntry: MeetingEntry = {
              id: Date.now().toString(),
              timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
              speaker: sourceLang === "es" ? "Participante (ES)" : sourceLang === "zh" ? "Participante (ZH)" : "Participante (EN)",
              originalText: phrase,
              translatedText: translated,
            };
            setMeetingHistory((prev) => [...prev, newEntry]);
            setTimeout(() => historyBottomRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
          }
        } else {
          interim += textSegment;
        }
      }
      setLiveTranscript(interim);
    };

    recognition.onend = () => {
      if (isMeetingActive) {
        try { recognition.start(); } catch {}
      }
    };

    recognitionMeetingRef.current = recognition;
    recognition.start();
    setIsMeetingActive(true);
  };

  const getLangName = (code: string) => {
    return LANGUAGES.find((l) => l.code === code)?.name || code;
  };

  return (
    <div className="h-screen bg-black text-white flex flex-col justify-between max-w-md mx-auto select-none overflow-hidden font-sans">
      
      {/* Barra superior estilo iPhone (Status / Top Bar) */}
      <div className="pt-2 px-5 flex justify-between items-center text-sm font-semibold text-white/90">
        <span className="text-xs tracking-tight">Traductor</span>
        <h2 className="text-sm font-bold text-white tracking-wide">
          {mode === "conversation" ? "Conversación" : mode === "meeting" ? "Reunión" : "Traducción"}
        </h2>
        <button
          onClick={() => setShowSettings(!showSettings)}
          className="p-1.5 rounded-full bg-neutral-900 text-neutral-400 hover:text-white"
        >
          <Settings className="w-4 h-4" />
        </button>
      </div>

      {/* Modal / Ajustes de IA */}
      {showSettings && (
        <div className="mx-4 my-2 p-3 bg-neutral-900 border border-neutral-800 rounded-2xl flex flex-col gap-2 text-xs z-50 shadow-2xl">
          <div className="flex items-center justify-between text-cyan-400 font-semibold">
            <span className="flex items-center gap-1.5"><Key className="w-3.5 h-3.5" /> Motor de IA / API</span>
            <button onClick={() => setShowSettings(false)} className="text-neutral-400 hover:text-white">✕</button>
          </div>
          <div>
            <label className="text-[10px] text-neutral-400 block mb-1">PROVEEDOR</label>
            <select
              value={provider}
              onChange={(e) => saveSettings(e.target.value, apiKey)}
              className="w-full bg-neutral-800 border border-neutral-700 rounded-lg p-2 text-white outline-none"
            >
              <option value="mymemory">MyMemory (Gratuito sin API Key)</option>
              <option value="gemini">Google Gemini 1.5 Flash (IA)</option>
              <option value="openai">OpenAI GPT-4o-mini (IA)</option>
              <option value="deepl">DeepL API (Empresarial)</option>
            </select>
          </div>
          {provider !== "mymemory" && (
            <div>
              <label className="text-[10px] text-neutral-400 block mb-1">API KEY</label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => saveSettings(provider, e.target.value)}
                placeholder="Pega tu API Key..."
                className="w-full bg-neutral-800 border border-neutral-700 rounded-lg p-2 text-white outline-none text-xs"
              />
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* MODO 1: CONVERSACIÓN ESTILO IPHONE TRANSLATE             */}
      {/* ========================================================= */}
      {mode === "conversation" && (
        <div className="flex-1 flex flex-col justify-between px-3 pt-2 pb-1 min-h-0">
          
          {/* Feed de burbujas tipo chat iPhone */}
          <div className="flex-1 overflow-y-auto px-1 py-2 flex flex-col gap-4">
            {conversationMessages.map((msg) => {
              const isRight = msg.side === "right";
              return (
                <div
                  key={msg.id}
                  className={`flex items-center gap-2 max-w-[88%] ${isRight ? "self-end flex-row-reverse" : "self-start flex-row"}`}
                >
                  {/* Botón de reproducción azul circular estilo iOS */}
                  <button
                    onClick={() => handleSpeech(msg.translatedText, msg.targetLang)}
                    className="w-8 h-8 rounded-full bg-cyan-500 hover:bg-cyan-400 active:scale-90 transition-all flex items-center justify-center text-black flex-shrink-0 shadow-md shadow-cyan-500/20"
                    title="Reproducir traducción"
                  >
                    <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                  </button>

                  {/* Burbuja estilo iOS Translate */}
                  <div className="bg-[#1c1c1e] border border-white/5 rounded-3xl p-4 shadow-xl flex flex-col gap-2">
                    {/* Texto Original */}
                    <p className="text-[15px] font-semibold text-white leading-snug">
                      {msg.originalText}
                    </p>
                    {/* Línea divisoria sutil */}
                    <div className="h-[1px] bg-white/10 w-full" />
                    {/* Texto Traducido en Cyan/Celeste iOS */}
                    <p className="text-[15px] font-bold text-cyan-400 leading-snug">
                      {msg.translatedText}
                    </p>
                  </div>
                </div>
              );
            })}
            <div ref={convBottomRef} />
          </div>

          {/* Cajas de entrada inferior de los dos idiomas estilo iOS */}
          <div className="pt-2 pb-1 flex flex-col gap-2">
            
            {/* Si está activo el teclado manual para un lado */}
            {activeSideInput && (
              <div className="flex gap-2 bg-[#1c1c1e] p-2 rounded-2xl border border-white/10 items-center animate-fade-in">
                <input
                  type="text"
                  autoFocus
                  value={conversationInputText}
                  onChange={(e) => setConversationInputText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addConversationMessage(conversationInputText, activeSideInput);
                  }}
                  placeholder={`Escribe en ${activeSideInput === "left" ? getLangName(sourceLang) : getLangName(targetLang)}...`}
                  className="flex-1 bg-transparent text-sm text-white outline-none px-2"
                />
                <button
                  onClick={() => addConversationMessage(conversationInputText, activeSideInput)}
                  className="p-2 bg-cyan-500 text-black rounded-xl font-bold"
                >
                  <Send className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setActiveSideInput(null)}
                  className="p-2 text-neutral-400 hover:text-white"
                >
                  ✕
                </button>
              </div>
            )}

            {/* Selector interactivo de Idiomas inferiores (lado izquierdo y derecho) */}
            <div className="flex justify-between items-end gap-3 px-1">
              
              {/* Lado izquierdo (Persona A) */}
              <div
                onClick={() => {
                  setActiveSideInput("left");
                  setConvListeningSide("left");
                }}
                className={`flex-1 bg-[#1c1c1e] hover:bg-[#252528] active:scale-[0.98] transition-all p-3 rounded-2xl border cursor-pointer ${
                  activeSideInput === "left" ? "border-cyan-500" : "border-white/5"
                }`}
              >
                <div className="flex items-center justify-between text-neutral-400 text-xs font-medium mb-1">
                  <span>{getLangName(sourceLang)}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </div>
                <p className="text-neutral-500 text-sm font-semibold">Introducir texto</p>
              </div>

              {/* Lado derecho (Persona B) */}
              <div
                onClick={() => {
                  setActiveSideInput("right");
                  setConvListeningSide("right");
                }}
                className={`flex-1 bg-[#1c1c1e] hover:bg-[#252528] active:scale-[0.98] transition-all p-3 rounded-2xl border cursor-pointer text-right ${
                  activeSideInput === "right" ? "border-cyan-500" : "border-white/5"
                }`}
              >
                <div className="flex items-center justify-between text-neutral-400 text-xs font-medium mb-1 flex-row-reverse">
                  <span>{getLangName(targetLang)}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </div>
                <p className="text-neutral-500 text-sm font-semibold">Enter text</p>
              </div>
            </div>

            {/* Gran botón central circular de Micrófono iOS (Cyan) */}
            <div className="flex justify-center items-center py-2">
              <button
                onClick={() => toggleConversationMic()}
                className={`w-16 h-16 rounded-full flex items-center justify-center transition-all shadow-xl active:scale-95 ${
                  isConvListening
                    ? "bg-rose-500 text-white animate-pulse ring-4 ring-rose-500/30"
                    : "bg-cyan-500 hover:bg-cyan-400 text-black shadow-cyan-500/30"
                }`}
                title="Presiona para hablar"
              >
                <Mic className="w-7 h-7 stroke-[2.5]" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODO 2: REUNIÓN EN TIEMPO REAL                            */}
      {/* ========================================================= */}
      {mode === "meeting" && (
        <div className="flex-1 flex flex-col justify-between p-4 min-h-0">
          <div className="flex items-center justify-between p-3 rounded-2xl bg-[#1c1c1e] border border-white/5">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${isMeetingActive ? "bg-red-500 animate-ping" : "bg-neutral-600"}`} />
              <span className="text-xs font-semibold">
                {isMeetingActive ? "Escuchando y traduciendo reunión..." : "Micrófono en pausa"}
              </span>
            </div>
            <button
              onClick={toggleMeetingRecording}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold ${
                isMeetingActive ? "bg-rose-600 text-white" : "bg-emerald-600 text-white"
              }`}
            >
              {isMeetingActive ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              {isMeetingActive ? "Detener" : "Iniciar"}
            </button>
          </div>

          {liveTranscript && (
            <div className="my-2 p-2 rounded-xl bg-cyan-950/40 border border-cyan-800/40 text-xs text-cyan-300 italic flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
              <span>Detectando: "{liveTranscript}"</span>
            </div>
          )}

          <div className="flex-1 my-3 bg-[#1c1c1e]/90 border border-white/5 rounded-2xl p-3 overflow-y-auto flex flex-col gap-2.5">
            {meetingHistory.length === 0 ? (
              <div className="m-auto text-center p-6 text-neutral-500 text-xs">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-30 text-cyan-400" />
                <p className="font-semibold text-neutral-400">Acta de Reunión Vacía</p>
                <p className="mt-1">Inicia la escucha para transcribir y traducir en vivo las conversaciones del equipo.</p>
              </div>
            ) : (
              meetingHistory.map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-[#2c2c2e] border border-white/5 text-xs flex flex-col gap-1">
                  <div className="flex justify-between items-center text-[10px] text-neutral-400 border-b border-white/5 pb-1">
                    <span className="font-bold text-cyan-400">{item.speaker}</span>
                    <span>{item.timestamp}</span>
                  </div>
                  <p className="text-neutral-300 italic">{item.originalText}</p>
                  <p className="text-white font-semibold pt-1">{item.translatedText}</p>
                </div>
              ))
            )}
            <div ref={historyBottomRef} />
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODO 3: TRADUCCIÓN NORMAL                                */}
      {/* ========================================================= */}
      {mode === "normal" && (
        <div className="flex-1 flex flex-col justify-between p-4 min-h-0">
          {/* Selector de Idiomas */}
          <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl p-2 flex items-center justify-between">
            <select
              value={sourceLang}
              onChange={(e) => setSourceLang(e.target.value)}
              className="bg-transparent text-sm font-semibold text-white outline-none cursor-pointer p-1"
            >
              {LANGUAGES.map((l) => <option key={l.code} value={l.code} className="bg-neutral-900">{l.flag} {l.name}</option>)}
            </select>
            <button onClick={handleSwap} className="p-2 bg-neutral-800 text-cyan-400 rounded-xl">
              <ArrowLeftRight className="w-4 h-4" />
            </button>
            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="bg-transparent text-sm font-semibold text-cyan-400 outline-none cursor-pointer p-1 text-right"
            >
              {LANGUAGES.map((l) => <option key={l.code} value={l.code} className="bg-neutral-900">{l.flag} {l.name}</option>)}
            </select>
          </div>

          {/* Entrada de texto */}
          <div className="my-3 flex-1 flex flex-col gap-3">
            <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl p-3 flex flex-col h-36">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Texto a traducir..."
                className="w-full flex-1 bg-transparent text-white placeholder-neutral-500 outline-none resize-none text-sm"
              />
            </div>

            <button
              onClick={handleTranslateNormal}
              disabled={isLoading || !inputText.trim()}
              className="w-full py-3 bg-cyan-500 hover:bg-cyan-400 text-black font-bold rounded-xl text-sm flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {isLoading ? "Traduciendo..." : "Traducir"}
            </button>

            <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl p-3 flex-1 flex flex-col">
              <div className="flex justify-between items-center text-xs text-cyan-400 font-semibold mb-1">
                <span>Traducción</span>
                {outputText && (
                  <button
                    onClick={() => {
                      navigator.clipboard.writeText(outputText);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="flex items-center gap-1 text-neutral-400 hover:text-white"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? "Copiado" : "Copiar"}
                  </button>
                )}
              </div>
              <p className="text-white text-sm whitespace-pre-wrap">{outputText || "El resultado aparecerá aquí..."}</p>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* BARRA INFERIOR DE NAVEGACIÓN ESTILO IPHONE (BOTTOM TABS)  */}
      {/* ========================================================= */}
      <nav className="bg-[#161618] border-t border-white/5 px-6 py-2 flex justify-around items-center rounded-t-3xl shadow-2xl">
        {/* Tab Traducir (Normal) */}
        <button
          onClick={() => setMode("normal")}
          className={`flex flex-col items-center gap-1 transition-all ${
            mode === "normal" ? "text-cyan-400 scale-105" : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <Languages className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight">Traducir</span>
        </button>

        {/* Tab Conversación (Destacado iPhone) */}
        <button
          onClick={() => setMode("conversation")}
          className={`flex flex-col items-center gap-1 transition-all ${
            mode === "conversation" ? "text-cyan-400 scale-105" : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <div className={`p-1 rounded-xl ${mode === "conversation" ? "bg-cyan-500/20" : ""}`}>
            <Users className="w-5 h-5" />
          </div>
          <span className="text-[10px] font-bold tracking-tight">Conversación</span>
        </button>

        {/* Tab Reunión */}
        <button
          onClick={() => setMode("meeting")}
          className={`flex flex-col items-center gap-1 transition-all ${
            mode === "meeting" ? "text-cyan-400 scale-105" : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <MessageSquare className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight">Reunión</span>
        </button>
      </nav>

    </div>
  );
}
