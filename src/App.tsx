import { useEffect, useRef, useState } from "react";

type BackendResponse = {
  message?: string;
};

const API_BASE = "http://127.0.0.1:8000";

declare global {
  interface Window {
    webkitSpeechRecognition?: any;
    SpeechRecognition?: any;
  }
}

export default function App() {
  const [backendMessage, setBackendMessage] = useState("Checking backend...");
  const [isConnected, setIsConnected] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const [micStatus, setMicStatus] = useState("Idle");
  const [sourceTranscript, setSourceTranscript] = useState("");
  const [translatedText, setTranslatedText] = useState("");
  const [ttsOutput, setTtsOutput] = useState("");

  const [sourceLang, setSourceLang] = useState("vi");
  const [targetLang, setTargetLang] = useState("en");

  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voice, setVoice] = useState("female");
  const [mode, setMode] = useState("fast");

  const [logs, setLogs] = useState<string[]>([
    "[12:00:01] Frontend started",
    "[12:00:02] Backend status checked",
    "[12:00:03] Waiting for microphone input",
  ]);

  const recognitionRef = useRef<any>(null);
  const translateTimerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const keepListeningRef = useRef(false);
  const latestSpokenTranslationRef = useRef("");
  const lastTranslatedInputRef = useRef("");
  const lastRenderedTranscriptRef = useRef("");
  const lastAcceptedSourceRef = useRef("");

  useEffect(() => {
    const checkBackend = async () => {
      try {
        const res = await fetch(`${API_BASE}/`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: BackendResponse = await res.json();
        setBackendMessage(data.message || "Backend connected");
        setIsConnected(true);
      } catch (error) {
        console.error("Backend connection error:", error);
        setBackendMessage("Cannot connect to backend");
        setIsConnected(false);
      }
    };

    void checkBackend();
  }, []);

  const addLog = (message: string) => {
    const now = new Date();
    const time = now.toLocaleTimeString("en-GB", { hour12: false });
    setLogs((prev) => [`[${time}] ${message}`, ...prev].slice(0, 12));
  };

  const getModeDelay = (selectedMode: string) => {
    if (selectedMode === "fast") return 120;
    if (selectedMode === "low") return 900;
    return 350;
  };

  const getSpeechRecognitionLang = () => {
    if (sourceLang === "en") return "en-US";
    return "vi-VN";
  };

  const normalizeText = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, "")
      .replace(/\s+/g, " ")
      .trim();

  const shouldIgnoreTranscript = (text: string) => {
    const clean = normalizeText(text);
    if (!clean) return true;
    if (clean.length < 4) return true;
    if (isSpeaking) return true;

    if (clean === normalizeText(lastAcceptedSourceRef.current)) return true;

    const lastSpoken = normalizeText(latestSpokenTranslationRef.current);
    if (lastSpoken && (lastSpoken.includes(clean) || clean.includes(lastSpoken))) {
      return true;
    }

    return false;
  };

  const stopRecognition = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsRecording(false);
    setMicStatus("Paused");
  };

  const startRecognition = () => {
    try {
      const SpeechRecognition =
        window.SpeechRecognition || window.webkitSpeechRecognition;

      if (!SpeechRecognition) {
        alert("Trình duyệt này không hỗ trợ SpeechRecognition. Hãy dùng Chrome hoặc Edge.");
        return;
      }

      const recognition = new SpeechRecognition();
      recognition.lang = getSpeechRecognitionLang();
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsRecording(true);
        setMicStatus("Listening...");
        addLog(`Realtime speech recognition started (${sourceLang} -> ${targetLang}, ${mode})`);
      };

      recognition.onresult = (event: any) => {
        if (isSpeaking) return;

        let finalText = "";
        let interimText = "";

        for (let i = 0; i < event.results.length; i += 1) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalText += transcript + " ";
          } else {
            interimText += transcript;
          }
        }

        const combined = `${finalText}${interimText}`.trim();
        if (!combined) return;

        if (shouldIgnoreTranscript(combined)) {
          addLog("Ignored probable noise/echo");
          return;
        }

        setSourceTranscript(combined);
        lastAcceptedSourceRef.current = combined;

        if (lastRenderedTranscriptRef.current !== combined) {
          lastRenderedTranscriptRef.current = combined;
          scheduleTranslate(combined);
        }
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event);
        addLog(`SpeechRecognition error: ${event?.error || "unknown"}`);
      };

      recognition.onend = () => {
        if (keepListeningRef.current && !isSpeaking) {
          try {
            recognition.start();
          } catch {
            // ignore
          }
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (error) {
      console.error("Start error:", error);
      setMicStatus("Mic error");
      addLog("Failed to start speech recognition");
    }
  };

  const speakTranslation = async (text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (latestSpokenTranslationRef.current === cleanText) return;
    latestSpokenTranslationRef.current = cleanText;

    stopRecognition();
    setIsSpeaking(true);
    setMicStatus("Speaker active");

    try {
      const res = await fetch(`${API_BASE}/tts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: cleanText,
          voice,
          mode,
          target_lang: targetLang,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`TTS failed: ${res.status} - ${errText}`);
      }

      const audioBlob = await res.blob();
      const audioUrl = URL.createObjectURL(audioBlob);

      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
      }

      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onended = () => {
        URL.revokeObjectURL(audioUrl);
        setIsSpeaking(false);

        if (keepListeningRef.current) {
          setTimeout(() => {
            startRecognition();
          }, 150);
        }
      };

      audio.onerror = () => {
        setIsSpeaking(false);

        if (keepListeningRef.current) {
          setTimeout(() => {
            startRecognition();
          }, 150);
        }
      };

      await audio.play();
      setTtsOutput(`Speaking: "${cleanText}"`);
      addLog(`TTS (${voice}, ${mode})`);
    } catch (error) {
      console.error("TTS error:", error);
      addLog("TTS request failed");
      setIsSpeaking(false);

      if (keepListeningRef.current) {
        setTimeout(() => {
          startRecognition();
        }, 150);
      }
    }
  };

  const translateText = async (text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (lastTranslatedInputRef.current === cleanText) return;
    lastTranslatedInputRef.current = cleanText;

    try {
      const res = await fetch(`${API_BASE}/translate-text`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          text: cleanText,
          source_lang: sourceLang,
          target_lang: targetLang,
        }),
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Translate failed: ${res.status} - ${errText}`);
      }

      const data = await res.json();
      const translated = (data.translation || "").trim();

      setTranslatedText(translated);

      if (
        translated &&
        autoSpeak &&
        translated.length > 6 &&
        translated !== latestSpokenTranslationRef.current
      ) {
        await speakTranslation(translated);
      }
    } catch (error) {
      console.error("Translate error:", error);
      addLog("Translation request failed");
    }
  };

  const scheduleTranslate = (text: string) => {
    const cleanText = text.trim();
    if (!cleanText) return;

    if (translateTimerRef.current) {
      window.clearTimeout(translateTimerRef.current);
    }

    translateTimerRef.current = window.setTimeout(() => {
      void translateText(cleanText);
    }, getModeDelay(mode));
  };

  const handleStart = () => {
    if (keepListeningRef.current) return;
    keepListeningRef.current = true;
    startRecognition();
  };

  const handleStop = () => {
    keepListeningRef.current = false;
    setIsRecording(false);
    setIsSpeaking(false);
    setMicStatus("Stopped");

    if (translateTimerRef.current) {
      window.clearTimeout(translateTimerRef.current);
      translateTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }

    latestSpokenTranslationRef.current = "";
    lastTranslatedInputRef.current = "";
    lastRenderedTranscriptRef.current = "";
    lastAcceptedSourceRef.current = "";

    addLog("Speech recognition stopped");
  };

  const handleClear = () => {
    setSourceTranscript("");
    setTranslatedText("");
    setTtsOutput("");
    setMicStatus("Idle");

    latestSpokenTranslationRef.current = "";
    lastTranslatedInputRef.current = "";
    lastRenderedTranscriptRef.current = "";
    lastAcceptedSourceRef.current = "";

    if (translateTimerRef.current) {
      window.clearTimeout(translateTimerRef.current);
      translateTimerRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = "";
    }

    addLog("Cleared transcript and output");
  };

  const toggleDirection = () => {
    if (keepListeningRef.current) {
      handleStop();
    }

    const newSource = targetLang;
    const newTarget = sourceLang;

    setSourceLang(newSource);
    setTargetLang(newTarget);
    setSourceTranscript("");
    setTranslatedText("");
    setTtsOutput("");
    addLog(`Switched language direction: ${newSource} -> ${newTarget}`);
  };

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Realtime Speech Translator</h1>
          <p className="subtitle">Vietnamese ↔ English realtime translation</p>
        </div>

        <div className="status-badges">
          <span className="badge">Mic: {isRecording ? "Recording" : "Ready"}</span>
          <span className="badge">STT: {isRecording ? "Running" : "Idle"}</span>
          <span className="badge">Translate: {isRecording || isSpeaking ? "Running" : "Idle"}</span>
          <span className="badge">TTS: {isSpeaking ? "Speaking" : autoSpeak ? "Auto" : "Idle"}</span>
        </div>
      </header>

      <section className="card">
        <h2>Backend status</h2>
        <div className="backend-row">
          <span className={`dot ${isConnected ? "dot-success" : "dot-error"}`} />
          <span>{backendMessage}</span>
        </div>
      </section>

      <section className="controls card">
        <button className="primary-btn" onClick={handleStart} disabled={keepListeningRef.current}>
          Start
        </button>
        <button className="secondary-btn" onClick={handleStop} disabled={!keepListeningRef.current}>
          Stop
        </button>
        <button className="secondary-btn" onClick={handleClear}>
          Clear
        </button>
        <button className="secondary-btn" onClick={toggleDirection}>
          Swap
        </button>

        <label className="inline-control">
          <span>Input</span>
          <select
            value={sourceLang}
            onChange={(e) => {
              if (keepListeningRef.current) handleStop();
              const newSource = e.target.value;
              setSourceLang(newSource);
              setTargetLang(newSource === "vi" ? "en" : "vi");
            }}
          >
            <option value="vi">Vietnamese</option>
            <option value="en">English</option>
          </select>
        </label>

        <label className="inline-control">
          <span>Output</span>
          <select
            value={targetLang}
            onChange={(e) => {
              if (keepListeningRef.current) handleStop();
              const newTarget = e.target.value;
              setTargetLang(newTarget);
              setSourceLang(newTarget === "vi" ? "en" : "vi");
            }}
          >
            <option value="en">English</option>
            <option value="vi">Vietnamese</option>
          </select>
        </label>

        <label className="inline-control">
          <span>Auto Speak</span>
          <input
            type="checkbox"
            checked={autoSpeak}
            onChange={(e) => setAutoSpeak(e.target.checked)}
          />
        </label>

        <label className="inline-control">
          <span>Voice</span>
          <select value={voice} onChange={(e) => setVoice(e.target.value)}>
            <option value="female">Female</option>
            <option value="male">Male</option>
          </select>
        </label>

        <label className="inline-control">
          <span>Mode</span>
          <select value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="fast">Fast</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
      </section>

      <section className="card">
        <h2>Microphone Input</h2>
        <div className="mic-box">
          <div className="mic-icon">🎤</div>
          <div>
            <p className="mic-status">{micStatus}</p>
            <div className="audio-bars">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
        </div>
      </section>

      <section className="transcript-grid">
        <div className="card transcript-card">
          <h2>{sourceLang === "vi" ? "Vietnamese Transcript" : "English Transcript"}</h2>
          <div className="single-line-box">
            <span className="stable-text">
              {sourceTranscript || "Waiting for speech..."}
            </span>
          </div>
        </div>

        <div className="card transcript-card">
          <h2>{targetLang === "vi" ? "Vietnamese Translation" : "English Translation"}</h2>
          <div className="single-line-box">
            <span className="stable-text">
              {translatedText || "Waiting for translation..."}
            </span>
          </div>
        </div>
      </section>

      <section className="metrics-grid">
        <div className="card metric-card">
          <h3>STT latency</h3>
          <p>{mode === "fast" ? "~120 ms" : mode === "medium" ? "~350 ms" : "~900 ms"}</p>
        </div>
        <div className="card metric-card">
          <h3>Translation latency</h3>
          <p>{mode === "fast" ? "~100 ms" : mode === "medium" ? "~250 ms" : "~500 ms"}</p>
        </div>
        <div className="card metric-card">
          <h3>TTS start delay</h3>
          <p>{mode === "fast" ? "Low" : mode === "medium" ? "Medium" : "Higher"}</p>
        </div>
        <div className="card metric-card">
          <h3>Total latency</h3>
          <p>{mode === "fast" ? "~220 ms" : mode === "medium" ? "~600 ms" : "~1.4 s"}</p>
        </div>
      </section>

      <section className="card">
        <h2>TTS Output</h2>
        <p className="tts-text">{ttsOutput || 'Speaking: "Waiting..."'}</p>
      </section>

      <section className="card">
        <h2>System Logs</h2>
        <div className="logs">
          {logs.map((log, index) => (
            <p key={index}>{log}</p>
          ))}
        </div>
      </section>
    </div>
  );
}