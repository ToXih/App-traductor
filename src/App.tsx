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
  Send,
  Menu,
  Save,
  Trash2,
  Calendar,
  Clock,
  FolderOpen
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

interface SavedMeeting {
  id: string;
  name: string;
  date: string; // ISO string para ordenar
  displayDate: string;
  sourceLang: string;
  targetLang: string;
  entries: MeetingEntry[];
}

interface ChatMessage {
  id: string;
  side: "left" | "right";
  lang: string;
  targetLang: string;
  originalText: string;
  translatedText: string;
  timestamp: string;
}

interface SavedConversation {
  id: string;
  name: string;
  date: string; // ISO string para ordenar
  displayDate: string;
  messages: ChatMessage[];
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

  // Guardado y lista de reuniones
  const [savedMeetings, setSavedMeetings] = useState<SavedMeeting[]>([]);
  const [showMeetingDrawer, setShowMeetingDrawer] = useState<boolean>(false);
  const [meetingSaveModal, setMeetingSaveModal] = useState<boolean>(false);
  const [meetingNameInput, setMeetingNameInput] = useState<string>("");

  // Modo Conversación
  const [conversationMessages, setConversationMessages] = useState<ChatMessage[]>([]);
  const [activeSideInput, setActiveSideInput] = useState<"left" | "right" | null>(null);
  const [conversationInputText, setConversationInputText] = useState<string>("");
  const [isConvListening, setIsConvListening] = useState<boolean>(false);
  const [convListeningSide, setConvListeningSide] = useState<"left" | "right" | "auto">("auto");
  const recognitionConvRef = useRef<any>(null);
  const convBottomRef = useRef<HTMLDivElement>(null);

  // Guardado y lista de conversaciones
  const [savedConversations, setSavedConversations] = useState<SavedConversation[]>([]);
  const [showConvDrawer, setShowConvDrawer] = useState<boolean>(false);
  const [convSaveModal, setConvSaveModal] = useState<boolean>(false);
  const [convNameInput, setConvNameInput] = useState<string>("");

  // Cargar configuración y datos guardados de localStorage
  useEffect(() => {
    const savedProv = localStorage.getItem("traductor_provider");
    const savedK = localStorage.getItem("traductor_key");
    if (savedProv) setProvider(savedProv);
    if (savedK) setApiKey(savedK);

    try {
      const storedMeetings = localStorage.getItem("traductor_saved_meetings");
      if (storedMeetings) setSavedMeetings(JSON.parse(storedMeetings));

      const storedConvs = localStorage.getItem("traductor_saved_conversations");
      if (storedConvs) setSavedConversations(JSON.parse(storedConvs));
    } catch (e) {
      console.error("Error al cargar datos guardados:", e);
    }
  }, []);

  const saveSettings = (newProvider: string, newKey: string) => {
    setProvider(newProvider);
    setApiKey(newKey);
    localStorage.setItem("traductor_provider", newProvider);
    localStorage.setItem("traductor_key", newKey);
  };

  // Guardar reuniones en localStorage
  const saveMeetingsToStorage = (updated: SavedMeeting[]) => {
    setSavedMeetings(updated);
    localStorage.setItem("traductor_saved_meetings", JSON.stringify(updated));
  };

  // Guardar conversaciones en localStorage
  const saveConversationsToStorage = (updated: SavedConversation[]) => {
    setSavedConversations(updated);
    localStorage.setItem("traductor_saved_conversations", JSON.stringify(updated));
  };

  // Traducción unificada optimizada con soporte robusto para Chino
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
          context: context || (mode === "conversation" ? "Conversación cara a cara" : "Reunión de trabajo"),
        },
      });
      return res.translated_text;
    } catch {
      // Fallback web con soporte de idiomas normalizados para API pública
      const pair = `${fromLang}|${toLang}`;
      const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${pair}`;
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 6000); // 6s timeout

      try {
        const res = await fetch(url, { signal: controller.signal });
        clearTimeout(timeoutId);
        const json = await res.json();
        return json.responseData?.translatedText || "Traducción no disponible";
      } catch {
        return "Error de conexión en traducción";
      }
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

  // Mapeo preciso de BCP-47 para SpeechRecognition
  const getSpeechLangTag = (code: string) => {
    if (code === "zh") return "cmn-Hans-CN"; // Chino mandarín simplificado oficial
    if (code === "en") return "en-US";
    return "es-ES";
  };

  // Modo Conversación: Enviar mensaje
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

    handleSpeech(translated, to);
  };

  // Reconocimiento por voz para Modo Conversación
  const toggleConversationMic = (forcedSide?: "left" | "right") => {
    if (isConvListening) {
      if (recognitionConvRef.current) recognitionConvRef.current.stop();
      setIsConvListening(false);
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("El reconocimiento por voz no está disponible en este navegador/dispositivo.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;

    const chosenSide = forcedSide || (convListeningSide === "right" ? "right" : "left");
    const langToListen = chosenSide === "left" ? sourceLang : targetLang;
    recognition.lang = getSpeechLangTag(langToListen);

    recognition.onresult = async (event: any) => {
      const transcript = event.results[0][0].transcript;
      if (transcript) {
        await addConversationMessage(transcript, chosenSide);
      }
    };

    recognition.onerror = () => setIsConvListening(false);
    recognition.onend = () => setIsConvListening(false);

    recognitionConvRef.current = recognition;
    recognition.start();
    setIsConvListening(true);
  };

  // Modo Reunión: Reconocimiento continuo con vista previa en vivo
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
    recognition.lang = getSpeechLangTag(sourceLang);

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
      if (interim) {
        setLiveTranscript(interim);
      }
    };

    recognition.onerror = (e: any) => {
      console.warn("Meeting Speech Recognition note:", e.error);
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

  // Guardar Reunión Actual
  const handleSaveCurrentMeeting = () => {
    if (meetingHistory.length === 0) {
      alert("No hay intervenciones para guardar en esta reunión.");
      return;
    }
    const name = meetingNameInput.trim() || `Reunión ${new Date().toLocaleDateString()}`;
    const newMeeting: SavedMeeting = {
      id: Date.now().toString(),
      name,
      date: new Date().toISOString(),
      displayDate: new Date().toLocaleString([], { dateStyle: "short", timeStyle: "short" }),
      sourceLang,
      targetLang,
      entries: [...meetingHistory],
    };
    const updated = [newMeeting, ...savedMeetings].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    saveMeetingsToStorage(updated);
    setMeetingNameInput("");
    setMeetingSaveModal(false);
  };

  // Cargar una reunión guardada
  const handleLoadMeeting = (m: SavedMeeting) => {
    setMeetingHistory(m.entries);
    setSourceLang(m.sourceLang);
    setTargetLang(m.targetLang);
    setShowMeetingDrawer(false);
  };

  // Eliminar una reunión guardada
  const handleDeleteMeeting = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = savedMeetings.filter((m) => m.id !== id);
    saveMeetingsToStorage(updated);
  };

  // Guardar Conversación Actual
  const handleSaveCurrentConversation = () => {
    if (conversationMessages.length === 0) {
      alert("No hay mensajes en la conversación para guardar.");
      return;
    }
    const name = convNameInput.trim() || `Conversación ${new Date().toLocaleDateString()}`;
    const newConv: SavedConversation = {
      id: Date.now().toString(),
      name,
      date: new Date().toISOString(),
      displayDate: new Date().toLocaleString([], { dateStyle: "short", timeStyle: "short" }),
      messages: [...conversationMessages],
    };
    const updated = [newConv, ...savedConversations].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
    );
    saveConversationsToStorage(updated);
    setConvNameInput("");
    setConvSaveModal(false);
  };

  const handleLoadConversation = (c: SavedConversation) => {
    setConversationMessages(c.messages);
    setShowConvDrawer(false);
  };

  const handleDeleteConversation = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = savedConversations.filter((c) => c.id !== id);
    saveConversationsToStorage(updated);
  };

  const getLangName = (code: string) => {
    return LANGUAGES.find((l) => l.code === code)?.name || code;
  };

  return (
    <div className="h-screen bg-black text-white flex flex-col justify-between max-w-md mx-auto select-none overflow-hidden font-sans">
      
      {/* Barra superior estilo iPhone (Status / Top Bar) */}
      <div className="pt-2 px-4 flex justify-between items-center text-sm font-semibold text-white/90 border-b border-white/5 pb-2">
        <div className="flex items-center gap-2">
          {/* Botón de 3 líneas (Menú de guardados para Reunión y Conversación) */}
          {mode === "meeting" && (
            <button
              onClick={() => setShowMeetingDrawer(true)}
              className="p-1.5 rounded-xl bg-neutral-900 border border-white/10 text-cyan-400 hover:text-white"
              title="Ver reuniones guardadas"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          {mode === "conversation" && (
            <button
              onClick={() => setShowConvDrawer(true)}
              className="p-1.5 rounded-xl bg-neutral-900 border border-white/10 text-cyan-400 hover:text-white"
              title="Ver conversaciones guardadas"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          <span className="text-xs text-neutral-400 tracking-tight font-normal">Traductor</span>
        </div>

        <h2 className="text-sm font-bold text-white tracking-wide">
          {mode === "conversation" ? "Conversación" : mode === "meeting" ? "Reunión" : "Traducción"}
        </h2>

        <div className="flex items-center gap-1.5">
          {/* Botón rápido para guardar reunión actual */}
          {mode === "meeting" && meetingHistory.length > 0 && (
            <button
              onClick={() => setMeetingSaveModal(true)}
              className="p-1.5 rounded-xl bg-neutral-900 border border-emerald-500/30 text-emerald-400 hover:text-emerald-300"
              title="Guardar acta de reunión"
            >
              <Save className="w-4 h-4" />
            </button>
          )}

          {/* Botón rápido para guardar conversación actual */}
          {mode === "conversation" && conversationMessages.length > 0 && (
            <button
              onClick={() => setConvSaveModal(true)}
              className="p-1.5 rounded-xl bg-neutral-900 border border-emerald-500/30 text-emerald-400 hover:text-emerald-300"
              title="Guardar conversación"
            >
              <Save className="w-4 h-4" />
            </button>
          )}

          <button
            onClick={() => setShowSettings(!showSettings)}
            className="p-1.5 rounded-xl bg-neutral-900 border border-white/10 text-neutral-400 hover:text-white"
            title="Ajustes de IA"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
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
      {/* DRAWER / PANEL: HISTORIAL DE REUNIONES GUARDADAS          */}
      {/* ========================================================= */}
      {showMeetingDrawer && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex justify-end">
          <div className="w-4/5 max-w-xs bg-neutral-900 h-full p-4 flex flex-col justify-between border-l border-white/10 shadow-2xl animate-fade-in">
            <div className="flex-1 overflow-y-auto flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-bold text-sm text-white flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-cyan-400" /> Reuniones Guardadas
                </span>
                <button onClick={() => setShowMeetingDrawer(false)} className="text-neutral-400 hover:text-white">✕</button>
              </div>

              {savedMeetings.length === 0 ? (
                <p className="text-xs text-neutral-500 italic py-6 text-center">No hay reuniones archivadas.</p>
              ) : (
                savedMeetings.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleLoadMeeting(item)}
                    className="p-2.5 rounded-xl bg-neutral-800/80 hover:bg-neutral-800 border border-white/5 cursor-pointer flex flex-col gap-1 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                      <button
                        onClick={(e) => handleDeleteMeeting(item.id, e)}
                        className="text-neutral-500 hover:text-rose-400 p-1"
                        title="Eliminar reunión"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-neutral-400">
                      <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> {item.displayDate}</span>
                      <span className="text-cyan-400 font-medium">{item.entries.length} frases</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL GUARDAR REUNIÓN */}
      {meetingSaveModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-neutral-900 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 shadow-2xl">
            <span className="font-bold text-sm text-white">Guardar Acta de Reunión</span>
            <input
              type="text"
              autoFocus
              value={meetingNameInput}
              onChange={(e) => setMeetingNameInput(e.target.value)}
              placeholder="Nombre de la reunión (ej. Proyecto X)..."
              className="bg-neutral-800 border border-white/10 rounded-xl p-2.5 text-xs text-white outline-none"
            />
            <div className="flex gap-2 justify-end pt-1">
              <button
                onClick={() => setMeetingSaveModal(false)}
                className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveCurrentMeeting}
                className="px-3 py-1.5 bg-cyan-500 text-black font-semibold text-xs rounded-xl"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* DRAWER / PANEL: HISTORIAL DE CONVERSACIONES GUARDADAS     */}
      {/* ========================================================= */}
      {showConvDrawer && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex justify-end">
          <div className="w-4/5 max-w-xs bg-neutral-900 h-full p-4 flex flex-col justify-between border-l border-white/10 shadow-2xl animate-fade-in">
            <div className="flex-1 overflow-y-auto flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-white/10 pb-2">
                <span className="font-bold text-sm text-white flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-cyan-400" /> Conversaciones
                </span>
                <button onClick={() => setShowConvDrawer(false)} className="text-neutral-400 hover:text-white">✕</button>
              </div>

              {savedConversations.length === 0 ? (
                <p className="text-xs text-neutral-500 italic py-6 text-center">No hay conversaciones guardadas.</p>
              ) : (
                savedConversations.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleLoadConversation(item)}
                    className="p-2.5 rounded-xl bg-neutral-800/80 hover:bg-neutral-800 border border-white/5 cursor-pointer flex flex-col gap-1 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-white truncate">{item.name}</span>
                      <button
                        onClick={(e) => handleDeleteConversation(item.id, e)}
                        className="text-neutral-500 hover:text-rose-400 p-1"
                        title="Eliminar"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-neutral-400">
                      <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {item.displayDate}</span>
                      <span className="text-cyan-400 font-medium">{item.messages.length} msgs</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL GUARDAR CONVERSACIÓN */}
      {convSaveModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-xs bg-neutral-900 border border-white/10 rounded-2xl p-4 flex flex-col gap-3 shadow-2xl">
            <span className="font-bold text-sm text-white">Guardar Conversación</span>
            <input
              type="text"
              autoFocus
              value={convNameInput}
              onChange={(e) => setConvNameInput(e.target.value)}
              placeholder="Nombre (ej. Charla con proveedor)..."
              className="bg-neutral-800 border border-white/10 rounded-xl p-2.5 text-xs text-white outline-none"
            />
            <div className="flex gap-2 justify-end pt-1">
              <button
                onClick={() => setConvSaveModal(false)}
                className="px-3 py-1.5 text-xs text-neutral-400 hover:text-white"
              >
                Cancelar
              </button>
              <button
                onClick={handleSaveCurrentConversation}
                className="px-3 py-1.5 bg-cyan-500 text-black font-semibold text-xs rounded-xl"
              >
                Guardar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODO 1: CONVERSACIÓN ESTILO IPHONE TRANSLATE             */}
      {/* ========================================================= */}
      {mode === "conversation" && (
        <div className="flex-1 flex flex-col justify-between px-3 pt-2 pb-1 min-h-0">
          
          {/* Feed de burbujas tipo chat */}
          <div className="flex-1 overflow-y-auto px-1 py-2 flex flex-col gap-4">
            {conversationMessages.length === 0 ? (
              <div className="m-auto text-center p-6 text-neutral-500 text-xs flex flex-col items-center">
                <Users className="w-8 h-8 mb-2 opacity-30 text-cyan-400" />
                <p className="font-semibold text-neutral-400">Conversación Vacía</p>
                <p className="mt-1">Selecciona el idioma de cada persona abajo, presiona el micrófono o toca para escribir.</p>
              </div>
            ) : (
              conversationMessages.map((msg) => {
                const isRight = msg.side === "right";
                return (
                  <div
                    key={msg.id}
                    className={`flex items-center gap-2 max-w-[88%] ${isRight ? "self-end flex-row-reverse" : "self-start flex-row"}`}
                  >
                    {/* Botón de reproducción */}
                    <button
                      onClick={() => handleSpeech(msg.translatedText, msg.targetLang)}
                      className="w-8 h-8 rounded-full bg-cyan-500 hover:bg-cyan-400 active:scale-90 transition-all flex items-center justify-center text-black flex-shrink-0 shadow-md shadow-cyan-500/20"
                      title="Reproducir traducción"
                    >
                      <Play className="w-3.5 h-3.5 fill-black ml-0.5" />
                    </button>

                    {/* Burbuja */}
                    <div className="bg-[#1c1c1e] border border-white/5 rounded-3xl p-4 shadow-xl flex flex-col gap-2">
                      <p className="text-[15px] font-semibold text-white leading-snug">
                        {msg.originalText}
                      </p>
                      <div className="h-[1px] bg-white/10 w-full" />
                      <p className="text-[15px] font-bold text-cyan-400 leading-snug">
                        {msg.translatedText}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={convBottomRef} />
          </div>

          {/* Cajas de entrada inferior de los dos idiomas */}
          <div className="pt-2 pb-1 flex flex-col gap-2">
            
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

            {/* Selector interactivo de Idiomas inferiores */}
            <div className="flex justify-between items-center gap-2 px-1">
              
              {/* Lado izquierdo (Persona A) */}
              <div
                className={`flex-1 min-w-0 bg-[#1c1c1e] hover:bg-[#252528] transition-all p-3 rounded-2xl border ${
                  activeSideInput === "left" ? "border-cyan-500" : "border-white/5"
                }`}
              >
                <div className="flex items-center justify-between text-neutral-400 text-xs font-medium mb-1">
                  <select
                    value={sourceLang}
                    onChange={(e) => setSourceLang(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer w-full truncate"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-neutral-900 text-white">
                        {l.flag} {l.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 pointer-events-none flex-shrink-0" />
                </div>
                <p
                  onClick={() => {
                    setActiveSideInput("left");
                    setConvListeningSide("left");
                  }}
                  className="text-neutral-400 hover:text-white text-sm font-semibold cursor-pointer truncate"
                >
                  Introducir texto...
                </p>
              </div>

              {/* Botón para intercambiar idiomas en Conversación */}
              <button
                onClick={handleSwap}
                className="p-2.5 bg-[#1c1c1e] hover:bg-[#252528] active:scale-95 transition-all text-cyan-400 rounded-xl border border-white/10 flex-shrink-0"
                title="Intercambiar idiomas"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>

              {/* Lado derecho (Persona B) */}
              <div
                className={`flex-1 min-w-0 bg-[#1c1c1e] hover:bg-[#252528] transition-all p-3 rounded-2xl border text-right ${
                  activeSideInput === "right" ? "border-cyan-500" : "border-white/5"
                }`}
              >
                <div className="flex items-center justify-between text-neutral-400 text-xs font-medium mb-1 flex-row-reverse">
                  <select
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                    className="bg-transparent text-xs font-semibold text-cyan-400 outline-none cursor-pointer text-right w-full truncate"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code} className="bg-neutral-900 text-white">
                        {l.flag} {l.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 pointer-events-none flex-shrink-0" />
                </div>
                <p
                  onClick={() => {
                    setActiveSideInput("right");
                    setConvListeningSide("right");
                  }}
                  className="text-neutral-400 hover:text-white text-sm font-semibold cursor-pointer truncate"
                >
                  Enter text...
                </p>
              </div>
            </div>

            {/* Botón central circular de Micrófono y botón Limpiar */}
            <div className="relative flex justify-center items-center py-2">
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

              <button
                onClick={() => {
                  setConversationMessages([]);
                  setConversationInputText("");
                  setActiveSideInput(null);
                }}
                disabled={conversationMessages.length === 0}
                className="absolute right-1 flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1c1c1e] hover:bg-[#252528] border border-white/10 text-xs font-semibold text-neutral-300 hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none transition-all"
                title="Limpiar conversación"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpiar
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
          
          {/* Selector de idiomas para la reunión */}
          <div className="bg-[#1c1c1e] border border-white/5 rounded-2xl p-2 mb-2 flex items-center justify-between">
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-400 font-medium px-1">IDIOMA HABLADO</span>
              <select
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                className="bg-transparent text-xs font-semibold text-white outline-none cursor-pointer p-1"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-neutral-900 text-white">
                    {l.flag} {l.name}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={handleSwap}
              className="p-2 bg-neutral-800 text-cyan-400 rounded-xl hover:bg-neutral-700 active:scale-95 transition-all"
              title="Intercambiar idiomas"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <div className="flex flex-col items-end">
              <span className="text-[10px] text-neutral-400 font-medium px-1">TRADUCIR A</span>
              <select
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="bg-transparent text-xs font-semibold text-cyan-400 outline-none cursor-pointer p-1 text-right"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-neutral-900 text-white">
                    {l.flag} {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 p-3 rounded-2xl bg-[#1c1c1e] border border-white/5">
            <div className="flex items-center gap-2 min-w-0">
              <div className={`w-3 h-3 rounded-full flex-shrink-0 ${isMeetingActive ? "bg-red-500 animate-ping" : "bg-neutral-600"}`} />
              <span className="text-xs font-semibold truncate">
                {isMeetingActive ? `Escuchando en ${getLangName(sourceLang)}...` : "Micrófono en pausa"}
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <button
                onClick={() => {
                  setMeetingHistory([]);
                  setLiveTranscript("");
                }}
                disabled={meetingHistory.length === 0 && !liveTranscript}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-300 hover:text-rose-400 disabled:opacity-30 disabled:pointer-events-none transition-all"
                title="Limpiar reunión"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Limpiar
              </button>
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
          </div>

          {/* Vista previa en vivo (ahora con soporte BCP-47 para chino mandarín) */}
          {liveTranscript && (
            <div className="my-2 p-2 rounded-xl bg-cyan-950/40 border border-cyan-800/40 text-xs text-cyan-300 italic flex items-center gap-2">
              <Radio className="w-3.5 h-3.5 text-cyan-400 animate-pulse flex-shrink-0" />
              <span className="truncate">Detectando ({getLangName(sourceLang)}): "{liveTranscript}"</span>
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
      {/* BARRA INFERIOR DE NAVEGACIÓN ESTILO IPHONE                */}
      {/* ========================================================= */}
      <nav className="bg-[#161618] border-t border-white/5 px-6 py-2 flex justify-around items-center rounded-t-3xl shadow-2xl">
        <button
          onClick={() => setMode("normal")}
          className={`flex flex-col items-center gap-1 transition-all ${
            mode === "normal" ? "text-cyan-400 scale-105" : "text-neutral-500 hover:text-neutral-300"
          }`}
        >
          <Languages className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight">Traducir</span>
        </button>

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
