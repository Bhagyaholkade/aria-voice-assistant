import { useEffect, useRef, useState } from 'react';
import './App.css';
import MessageContent from './MessageContent.jsx';
import About from './About.jsx';

// Dev: the local backend. Production: the backend serves this app, so calls go to the same address.
const API = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://127.0.0.1:3000' : '');

// Language codes returned by the backend (detected automatically).
const LANGUAGE_NAMES = {
  'en-IN': 'English',
  'kn-IN': 'ಕನ್ನಡ',
  'hi-IN': 'हिन्दी',
  'mr-IN': 'मराठी',
  'gu-IN': 'ગુજરાતી',
  'ta-IN': 'தமிழ்',
};

const SUGGESTIONS = [
  'Plan my day in three steps',
  'ನನಗೆ ಒಂದು ಮೋಜಿನ ಸಂಗತಿ ಹೇಳಿ',
  'मुझे एक मज़ेदार तथ्य बताओ',
  'मला एक छान गोष्ट सांगा',
  'આજે અમદાવાદમાં હવામાન કેવું છે?',
];

const STATUS_LABELS = {
  listening: 'Listening…',
  processing: 'Recognising speech…',
  thinking: 'Generating response…',
  preparing: 'Preparing voice…',
  speaking: 'Speaking',
  interrupted: 'Interrupted',
  error: 'Something went wrong',
  active: 'Your turn',
  idle: 'Tap the mic to talk',
};

// Pick an audio format the browser can record and Sarvam accepts.
const RECORDING_TYPE = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4']
  .find((type) => window.MediaRecorder?.isTypeSupported(type));

// Silence detection for the microphone
const SILENCE_LEVEL = 12; // 0-128, louder than this counts as speech
const SILENCE_MS = 1200; // stop after this much quiet once the user has spoken
const NO_SPEECH_MS = 8000; // give up if nothing is said
const MAX_RECORD_MS = 25000; // Sarvam accepts up to 30 seconds

// The part of a reply that is read aloud: code blocks (including one still being
// streamed) are skipped and inline `code` loses its backticks. The text on screen is unchanged.
function toSpeech(text) {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`([^`\n]*)`/g, '$1')
    .replace(/[*#~>|]+/g, ' '); // stray markdown symbols would be read out or cause odd pauses
}

// Gapless speech: each clip's own leading/trailing silence is trimmed, then clips are played
// back to back with one steady, sentence-like pause between them.
const CLIP_EDGE_S = 0.04; // quiet kept at each end of a clip so no word is cut
const CLIP_PAUSE_S = 0.22; // pause between clips
const FADE_S = 0.005; // tiny fade in/out to avoid clicks

function trimSilence(context, buffer) {
  const samples = buffer.getChannelData(0);
  let start = 0;
  let end = samples.length - 1;
  while (start < end && Math.abs(samples[start]) < 0.01) start++;
  while (end > start && Math.abs(samples[end]) < 0.01) end--;

  const edge = Math.round(CLIP_EDGE_S * buffer.sampleRate);
  start = Math.max(0, start - edge);
  end = Math.min(samples.length, end + edge);
  if (end - start < buffer.sampleRate * 0.05) return buffer;

  const trimmed = context.createBuffer(buffer.numberOfChannels, end - start, buffer.sampleRate);
  const fade = Math.round(FADE_S * buffer.sampleRate);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel).slice(start, end);
    for (let i = 0; i < fade; i++) {
      data[i] *= i / fade;
      data[data.length - 1 - i] *= i / fade;
    }
    trimmed.copyToChannel(data, channel);
  }
  return trimmed;
}

async function api(path, options) {
  const response = await fetch(API + path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || `Request failed (${response.status})`);
  }
  return response;
}

function App() {
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  // The About page is the landing page; 'info' means it was opened from the top bar mid-chat.
  const [aboutMode, setAboutMode] = useState('landing');
  const [error, setError] = useState('');
  const [detectedLanguage, setDetectedLanguage] = useState(null);
  const [notice, setNotice] = useState('');

  const [loading, setLoading] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [interrupted, setInterrupted] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false); // true only while audio is actually playing
  const [preparingVoice, setPreparingVoice] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [muted, setMuted] = useState(false);

  // Refs hold the latest values for async callbacks (audio, streaming).
  const conversationIdRef = useRef(null);
  const loadingRef = useRef(false);
  const voiceModeRef = useRef(false);
  const mutedRef = useRef(false);
  const micRef = useRef(null); // microphone MediaStream
  const recordingRef = useRef(null); // { cancel } for the active recording
  const pendingSpeechRef = useRef(0);
  const speechRoundRef = useRef(0);
  const playQueueRef = useRef(Promise.resolve()); // keeps clips in order
  const audioContextRef = useRef(null);
  const activeSourcesRef = useRef(new Set()); // clips playing or scheduled
  const nextStartRef = useRef(0); // when the next clip may start (AudioContext time)
  const speechAbortRef = useRef(new AbortController()); // cancels pending TTS requests
  const abortRef = useRef(null);
  const transcriptRef = useRef(null);
  const followRef = useRef(true); // keep scrolled to the newest text unless the user scrolls up
  const [showJump, setShowJump] = useState(false);

  const setConversation = (id) => {
    conversationIdRef.current = id;
    setConversationId(id);
  };
  const setBusy = (on) => {
    loadingRef.current = on;
    setLoading(on);
  };
  const setVoice = (on) => {
    voiceModeRef.current = on;
    setVoiceMode(on);
  };

  useEffect(() => {
    const transcript = transcriptRef.current;
    if (transcript && followRef.current) transcript.scrollTop = transcript.scrollHeight;
  }, [messages]);

  const handleTranscriptScroll = () => {
    const transcript = transcriptRef.current;
    const atBottom = transcript.scrollHeight - transcript.scrollTop - transcript.clientHeight < 80;
    followRef.current = atBottom;
    setShowJump(!atBottom);
  };

  const jumpToLatest = () => {
    followRef.current = true;
    setShowJump(false);
    transcriptRef.current.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' });
  };

  // ---------- Conversations ----------

  const loadConversations = async () => {
    const list = await (await api('/conversations')).json();
    setConversations(list);
    return list;
  };

  const loadConversation = async (id) => {
    const conversation = await (await api(`/conversations/${id}`)).json();
    setConversation(conversation.id);
    setMessages(
      conversation.messages.map(({ role, content, language, inputType }) => ({
        role,
        content,
        language,
        inputType,
      }))
    );
  };

  const openConversation = async (id) => {
    stopVoice();
    try {
      await loadConversation(id);
      setHistoryOpen(false);
      setError('');
    } catch {
      setError('Could not open this conversation.');
    }
  };

  // The conversation is created on the backend when the first message is sent.
  const newConversation = () => {
    stopVoice();
    setConversation(null);
    setMessages([]);
    setInput('');
    setHistoryOpen(false);
  };

  // ---------- Step 1: record the user's voice ----------

  const startListening = async () => {
    if (!voiceModeRef.current || loadingRef.current || pendingSpeechRef.current > 0) {
      return;
    }

    try {
      micRef.current ??= await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError('Microphone access was blocked.');
      setVoice(false);
      return;
    }
    if (!voiceModeRef.current || recordingRef.current) return;

    const recorder = new MediaRecorder(micRef.current, RECORDING_TYPE ? { mimeType: RECORDING_TYPE } : {});
    const chunks = [];
    let heardSpeech = false;
    let cancelled = false;

    recorder.ondataavailable = (event) => chunks.push(event.data);
    recorder.onstop = () => {
      recordingRef.current = null;
      setListening(false);
      releaseMic(); // the browser's mic indicator turns off between turns
      if (cancelled) return;
      if (heardSpeech) transcribe(new Blob(chunks, { type: recorder.mimeType }));
      else setVoice(false); // nobody spoke: leave hands-free mode instead of looping
    };

    recordingRef.current = {
      cancel: () => {
        cancelled = true;
        if (recorder.state === 'recording') recorder.stop();
      },
    };
    recorder.start();
    setListening(true);
    setNotice('');

    // Stop automatically when the user goes quiet.
    const audioContext = new AudioContext();
    const analyser = audioContext.createAnalyser();
    audioContext.createMediaStreamSource(micRef.current).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let elapsed = 0;
    let quietFor = 0;

    const timer = setInterval(() => {
      if (recorder.state !== 'recording') {
        clearInterval(timer);
        audioContext.close();
        return;
      }

      analyser.getByteTimeDomainData(samples);
      const level = Math.max(...samples.map((v) => Math.abs(v - 128)));
      elapsed += 100;
      quietFor = level > SILENCE_LEVEL ? 0 : quietFor + 100;
      if (quietFor === 0) heardSpeech = true;

      const finished = heardSpeech && quietFor > SILENCE_MS;
      const tooLong = elapsed > (heardSpeech ? MAX_RECORD_MS : NO_SPEECH_MS);
      if (finished || tooLong) recorder.stop();
    }, 100);
  };

  const stopListening = () => {
    recordingRef.current?.cancel();
    recordingRef.current = null;
    setListening(false);
  };

  const releaseMic = () => {
    micRef.current?.getTracks().forEach((track) => track.stop());
    micRef.current = null;
  };

  // ---------- Step 2: speech -> text + language detection ----------

  const transcribe = async (audio) => {
    const controller = new AbortController();
    abortRef.current = controller;
    setTranscribing(true);

    try {
      const form = new FormData();
      form.append('audio', audio, 'speech');
      const result = await (
        await api('/realtime/transcribe', {
          method: 'POST',
          body: form,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(40000)]),
        })
      ).json();

      if (abortRef.current !== controller || !voiceModeRef.current) return;
      abortRef.current = null;
      setTranscribing(false);

      if (result.unclear) {
        // Empty speech or a language we can't detect reliably: ask again.
        setNotice("Sorry, I didn't catch that. Please say it again.");
        startListening();
        return;
      }

      setDetectedLanguage(result.languageCode);
      sendMessage(result.transcript, result.languageCode, 'voice');
    } catch (err) {
      if (abortRef.current !== controller) return; // cancelled by the user
      abortRef.current = null;
      setTranscribing(false);
      console.error('Transcription error:', err);
      setVoice(false);
      setError(`Could not recognise your voice: ${err.message}`);
    }
  };

  // ---------- Step 4: text -> speech (played in order) ----------

  const getAudioContext = () => {
    audioContextRef.current ??= new AudioContext();
    audioContextRef.current.resume();
    return audioContextRef.current;
  };

  // Every reply is spoken (typed or voice) unless Aria is muted.
  const speak = (text, replyLanguage) => {
    if (!text.trim() || mutedRef.current) return;

    const round = speechRoundRef.current;
    const context = getAudioContext();
    // Start fetching and decoding now (in parallel); clips are scheduled in order.
    const audio = api('/realtime/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language: replyLanguage }),
      signal: AbortSignal.any([speechAbortRef.current.signal, AbortSignal.timeout(45000)]),
    })
      .then((response) => response.arrayBuffer())
      .then((data) => context.decodeAudioData(data));

    pendingSpeechRef.current++;
    if (!activeSourcesRef.current.size) setPreparingVoice(true);

    playQueueRef.current = playQueueRef.current.then(async () => {
      try {
        const buffer = await audio;
        if (round === speechRoundRef.current) schedule(trimSilence(context, buffer), round);
      } catch (err) {
        if (err.name === 'AbortError' || round !== speechRoundRef.current) return; // cancelled
        console.error('Speech error:', err);
        setError(`Voice output failed: ${err.message}`);
        finishClip(round);
      }
    });
  };

  // Queues a clip right after the previous one on the audio timeline.
  const schedule = (buffer, round) => {
    const context = audioContextRef.current;
    const startAt = Math.max(context.currentTime + 0.05, nextStartRef.current);
    nextStartRef.current = startAt + buffer.duration + CLIP_PAUSE_S;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      finishClip(round);
    };
    activeSourcesRef.current.add(source);
    source.start(startAt);

    // "Speaking" only once sound actually starts.
    setTimeout(() => {
      if (round !== speechRoundRef.current) return;
      setPreparingVoice(false);
      setSpeaking(true);
    }, (startAt - context.currentTime) * 1000);
  };

  const finishClip = (round) => {
    if (round !== speechRoundRef.current) return; // cancelled
    pendingSpeechRef.current--;
    if (!activeSourcesRef.current.size) {
      setSpeaking(false);
      setPreparingVoice(pendingSpeechRef.current > 0);
    }
    listenIfIdle();
  };

  const stopSpeaking = () => {
    speechRoundRef.current++;
    pendingSpeechRef.current = 0;
    speechAbortRef.current.abort();
    speechAbortRef.current = new AbortController();
    activeSourcesRef.current.forEach((source) => {
      try {
        source.stop();
      } catch {
        // not started yet
      }
    });
    activeSourcesRef.current.clear();
    nextStartRef.current = 0;
    setSpeaking(false);
    setPreparingVoice(false);
  };

  // In voice mode, start listening again once the AI has finished talking.
  const listenIfIdle = () => {
    if (pendingSpeechRef.current > 0 || loadingRef.current) return;
    startListening();
  };

  // ---------- Step 3: chat with the AI (streamed) ----------

  const sendMessage = async (raw, spokenLanguage, inputType = 'text') => {
    const text = raw.trim();
    if (!text || loadingRef.current) return;
    getAudioContext(); // unlock audio while still inside the click/submit
    followRef.current = true; // show the new question and its answer
    setShowJump(false);

    stopListening();
    stopSpeaking();
    setInput('');
    setError('');
    setNotice('');
    setInterrupted(false);
    setBusy(true);
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: text, language: spokenLanguage, inputType },
      { role: 'assistant', content: '' },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;

    let replyLanguage = spokenLanguage;
    const showReply = (content) =>
      setMessages((prev) => [
        ...prev.slice(0, -1),
        { role: 'assistant', content, language: replyLanguage },
      ]);

    let reply = '';
    let spokenLength = 0; // how much of toSpeech(reply) has been sent to speech
    let spokenOnce = false;

    try {
      let id = conversationIdRef.current;
      if (!id) {
        id = (await (await api('/conversations', { method: 'POST' })).json()).id;
        setConversation(id);
      }

      const response = await api('/realtime/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Voice sends the STT-detected language; typed text is detected by the backend.
        body: JSON.stringify({ conversationId: id, message: text, language: spokenLanguage, inputType }),
        signal: controller.signal,
      });
      replyLanguage = response.headers.get('X-Language') || 'en-IN';
      setDetectedLanguage(replyLanguage);
      setMessages((prev) =>
        prev.map((item, i) => (i === prev.length - 2 ? { ...item, language: replyLanguage } : item))
      );

      // Show each chunk as it arrives and speak every finished sentence.
      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        reply += decoder.decode(value, { stream: true });
        showReply(reply);

        const unspoken = toSpeech(reply).slice(spokenLength);
        // A sentence ends at . ! ? । followed by a space (so console.log is not split).
        const sentences = unspoken.match(/^[\s\S]*[.!?।](?=\s)/);
        // The first piece is sent as soon as a sentence ends (quick start); later pieces
        // group a few sentences so the voice keeps a natural flow across them.
        if (sentences && sentences[0].length >= (spokenOnce ? 120 : 25)) {
          speak(sentences[0], replyLanguage);
          spokenLength += sentences[0].length;
          spokenOnce = true;
        }
      }

      speak(toSpeech(reply).slice(spokenLength), replyLanguage);
      if (!reply) showReply('Sorry, I could not get an answer. Please try again.');
      loadConversations().catch(console.error);
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Chat error:', err);
      setError(`Could not get a reply: ${err.message}`);
      showReply(
        reply
          ? `${reply}\n\nConnection interrupted.`
          : 'Sorry, something went wrong. Please try again.'
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setBusy(false);
        listenIfIdle();
      }
    }
  };

  // Stop the current reply (both text generation and speech).
  const cancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setTranscribing(false);
    stopSpeaking();
    setMessages((prev) =>
      prev.at(-1)?.role === 'assistant' && !prev.at(-1).content ? prev.slice(0, -1) : prev
    );
  };

  // ---------- Voice controls ----------

  const startVoice = () => {
    getAudioContext(); // unlock audio during the click
    setVoice(true);
    startListening();
  };

  const stopVoice = () => {
    setVoice(false);
    stopListening();
    releaseMic();
    cancel();
  };

  const interrupt = () => {
    getAudioContext();
    const wasBusy = loadingRef.current || pendingSpeechRef.current > 0;
    cancel();
    if (wasBusy) {
      setInterrupted(true);
      setTimeout(() => setInterrupted(false), 1500);
    }
    setVoice(true);
    startListening();
  };

  const toggleMute = () => {
    mutedRef.current = !mutedRef.current;
    setMuted(mutedRef.current);
    if (mutedRef.current) {
      stopSpeaking();
      listenIfIdle();
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage(input);
  };

  // On startup, load the history list; the chat itself starts empty.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after async fetches
    loadConversations()
      .catch(() =>
        setError('Could not reach the backend. Check that it and MySQL are running.')
      );
    const sources = activeSourcesRef.current; // the same Set for the app's lifetime
    return () => {
      recordingRef.current?.cancel();
      sources.forEach((source) => source.stop());
      audioContextRef.current?.close();
      micRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  // ---------- UI ----------

  const status = listening
    ? 'listening'
    : transcribing
      ? 'processing'
      : speaking
        ? 'speaking'
        : loading
          ? 'thinking'
          : preparingVoice
            ? 'preparing'
            : interrupted
            ? 'interrupted'
            : error
              ? 'error'
              : voiceMode
                ? 'active'
                : 'idle';

  const hasMessages = messages.length > 0;

  const voiceStatus = (
    <>
    <div className={`orb orb-${status}`}>
      <span className="halo" />
      <span className="wave w1" />
      <span className="wave w2" />
      <span className="wave w3" />
      <div className="blob" />
      <div className="core">
        <div className="eq">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} style={{ '--i': i }} />
          ))}
        </div>
      </div>
    </div>
    <p className="status-text">{notice || STATUS_LABELS[status]}</p>
    {detectedLanguage && (
      <span className="lang-label" title="Detected language">
        {LANGUAGE_NAMES[detectedLanguage]}
      </span>
    )}
    </>
  );

  return (
    <div className={`app status-${status} ${hasMessages ? 'has-messages' : ''}`}>
      <div className="backdrop" aria-hidden="true">
        <span className="glow g1" />
        <span className="glow g2" />
        <span className="noise" />
      </div>

      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <span className="brand-name">Aria</span>
          <span className="brand-sub">Multilingual</span>
        </div>

        {hasMessages && <div className="topbar-status">{voiceStatus}</div>}

        <div className="top-actions">
          <button className="icon-btn" onClick={() => setAboutMode('info')} title="About Aria">
            <Icon name="info" />
          </button>
          <button
            className={`icon-btn ${historyOpen ? 'is-active' : ''}`}
            onClick={() => setHistoryOpen((open) => !open)}
            title="Conversation history"
          >
            <Icon name="history" />
          </button>
          <button className="icon-btn" onClick={newConversation} title="New conversation">
            <Icon name="refresh" />
          </button>
        </div>
      </header>

      {aboutMode && (
        <About
          onClose={() => {
            if (aboutMode === 'landing') newConversation();
            setAboutMode(null);
          }}
          onStart={() => {
            if (aboutMode === 'landing') newConversation();
            setAboutMode(null);
            startVoice();
          }}
        />
      )}

      {historyOpen && (
        <aside className="history">
          <div className="history-head">
            <span>Conversation history</span>
            <button className="icon-btn sm" onClick={() => setHistoryOpen(false)} title="Close">
              <Icon name="close" />
            </button>
          </div>

          {conversations.length === 0 && <small>No saved conversations yet.</small>}

          {conversations.map((item) => (
            <button
              key={item.id}
              className={`history-item ${item.id === conversationId ? 'is-active' : ''}`}
              onClick={() => openConversation(item.id)}
            >
              <strong>{item.title || 'New conversation'}</strong>
              <small>{new Date(item.updatedAt).toLocaleString()}</small>
            </button>
          ))}
        </aside>
      )}

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {!hasMessages && <section className="stage">{voiceStatus}</section>}

      <div className="transcript-wrap">
      <section className="transcript" ref={transcriptRef} onScroll={handleTranscriptScroll}>
        <div className="transcript-inner">
          {!hasMessages && (
            <div className="intro">
              <h1>
                Hi, I’m <span>Aria</span>.
              </h1>
              <p>Just speak — or try one of these.</p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => sendMessage(s)} disabled={loading}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((item, index) => (
            <div key={index} className={`line line-${item.role}`}>
              <span className="speaker">
                {item.role === 'user' ? 'You' : 'Aria'}
                {item.language && ` · ${LANGUAGE_NAMES[item.language] ?? item.language}`}
                {item.role === 'user' && item.inputType === 'voice' && ' · voice'}
              </span>
              {item.content ? (
                item.role === 'assistant' ? (
                  <MessageContent text={item.content} />
                ) : (
                  <p>{item.content}</p>
                )
              ) : (
                <div className="typing">
                  <span />
                  <span />
                  <span />
                </div>
              )}
            </div>
          ))}

        </div>
      </section>
      {showJump && (
        <button type="button" className="jump-latest" onClick={jumpToLatest}>
          ↓ Latest
        </button>
      )}
      </div>

      <footer className="dock">
        <div className="controls">
          <button className="ctrl" onClick={interrupt} title="Interrupt and listen">
            <Icon name="hand" />
            <span>Interrupt</span>
          </button>

          {voiceMode ? (
            <button className="mic is-live" onClick={stopVoice} title="End voice conversation">
              <Icon name="stop" />
            </button>
          ) : (
            <button className="mic" onClick={startVoice} disabled={loading} title="Start voice conversation">
              <Icon name="mic" />
            </button>
          )}

          <button
            className={`ctrl ${muted ? 'is-on' : ''}`}
            onClick={toggleMute}
            title={muted ? 'Unmute Aria' : 'Mute Aria'}
          >
            <Icon name={muted ? 'muted' : 'volume'} />
            <span>{muted ? 'Unmute' : 'Mute'}</span>
          </button>
        </div>

        <form className="composer" onSubmit={handleSubmit}>
          <Icon name="keyboard" />
          <input
            type="text"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder={listening ? 'Listening…' : 'Or type a message…'}
            disabled={loading}
          />
          {loading || speaking || preparingVoice ? (
            <button type="button" className="send stop" onClick={cancel} title="Stop">
              <Icon name="stop" />
            </button>
          ) : (
            <button type="submit" className="send" disabled={!input.trim()} title="Send">
              <Icon name="send" />
            </button>
          )}
        </form>
      </footer>
    </div>
  );
}

// Minimal inline icon set (stroke icons, 24px grid)
const ICONS = {
  mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4M8 21h8" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="2.5" />,
  hand: <path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V5.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a6 6 0 0 1-4.7-2.3L3 16.4a1.6 1.6 0 0 1 2.4-2.1L8 16.5" />,
  volume: <><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" /></>,
  muted: <><path d="M11 5 6 9H3v6h3l5 4V5Z" /><path d="m22 9-6 6M16 9l6 6" /></>,
  refresh: <path d="M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
  keyboard: <><rect x="2" y="6" width="20" height="12" rx="2.5" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></>,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></>,
  history: <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8" /><path d="M3 3v5h5M12 7v5l3 2" /></>,
};

function Icon({ name }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

export default App;
