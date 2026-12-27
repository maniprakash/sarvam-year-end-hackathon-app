"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { isVoiceLanguage, languageLabel, languages, type VoiceLanguageCode } from "@/lib/languages";
import { requestMicrophone } from "@/lib/microphone";
import type { AbandonedCart, CallOutcome, CartStatus, CompletedCall, IntentTag, RecoveryAnalytics, TranscriptMessage } from "@/lib/types";

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

function requestError(error: unknown, fallback: string): string {
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return "The request timed out. It may still be processing; refresh the dashboard before retrying.";
  }
  return error instanceof Error ? error.message : fallback;
}

type TurnResult = {
  callId: string;
  replyText: string;
  userText: string;
  audioBase64: string | null;
  audioWarning?: string | null;
  outcome: CallOutcome;
  discountOffered: string;
  localizedCartSummary?: { original: string; translated: string }[];
  completed: boolean;
  turnCount: number;
  intentTag?: IntentTag | null;
  managerSummary?: string;
};

function IntentBadge({ tag }: { tag: IntentTag }) {
  const styles: Record<IntentTag, string> = {
    "High Intent": "high", "Price Sensitive": "price",
    "Callback Later": "callback", "Not Interested": "not-interested",
  };
  return <span className={`intent-badge intent-${styles[tag]}`}>{tag}</span>;
}

const money = (amount: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(amount);

function Icon({ name, size = 20 }: { name: "spark" | "phone" | "mic" | "send" | "close" | "cart" | "arrow"; size?: number }) {
  const paths = {
    spark: <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z" />,
    phone: <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.4 2.8a2 2 0 0 1-.6 1.7L7.6 9.5a16 16 0 0 0 6.9 6.9l1.3-1.3a2 2 0 0 1 1.7-.6l2.8.4a2 2 0 0 1 1.7 2Z" />,
    mic: <><rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0M12 17v4m-3 0h6" /></>,
    send: <><path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13" /></>,
    close: <path d="m18 6-12 12M6 6l12 12" />,
    cart: <><circle cx="9" cy="21" r="1" /><circle cx="20" cy="21" r="1" /><path d="M2 3h2l2.5 12.5a2 2 0 0 0 2 1.5h9.7a2 2 0 0 0 2-1.6L22 7H5" /></>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function Home() {
  const [token, setToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (!supabaseBrowser) return;
    const client = supabaseBrowser;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session) => {
      setToken(session?.access_token ?? null);
      setAuthLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  async function signIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabaseBrowser) return;
    setSigningIn(true);
    setAuthError("");
    try {
      const { error } = await supabaseBrowser.auth.signInWithPassword({ email, password });
      if (error) {
        setAuthError(error.message);
      } else {
        setPassword("");
      }
    } catch {
      setAuthError("Could not reach the sign-in service. Please try again.");
    } finally {
      setSigningIn(false);
    }
  }

  if (!supabaseBrowser) {
    return <main className="auth-page"><div className="auth-card"><h1>Configuration required</h1><p>Set the Supabase URL and anonymous key for this deployment.</p></div></main>;
  }
  if (authLoading) return <main className="auth-page"><div className="auth-card">Checking your session...</div></main>;
  if (!token) {
    return <main className="auth-page"><div className="auth-card">
      <div className="eyebrow muted"><Icon name="spark" size={16} /> CARTVOICE</div>
      <h1>Welcome back.</h1>
      <p>Sign in with an authorized account to access your workspace.</p>
      <div className="judge-callout"><strong>Hackathon Judge Access</strong><span>Demo credentials are available in the project README.</span></div>
      <form className="auth-form" onSubmit={(event) => void signIn(event)}>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        {authError && <div className="notice error" role="alert">{authError}</div>}
        <button type="submit" className="auth-submit" disabled={signingIn}>{signingIn ? "Signing in..." : "Sign in"}</button>
      </form>
    </div></main>;
  }
  return <Dashboard token={token} />;
}

function Dashboard({ token }: { token: string }) {
  const [carts, setCarts] = useState<AbandonedCart[]>([]);
  const [analytics, setAnalytics] = useState<RecoveryAnalytics | null>(null);
  const [loadingCarts, setLoadingCarts] = useState(true);
  const [pageError, setPageError] = useState("");
  const [filter, setFilter] = useState<"all" | Extract<CartStatus, "pending" | "recovered" | "callback">>("all");
  const [historyCart, setHistoryCart] = useState<AbandonedCart | null>(null);
  const [savedCalls, setSavedCalls] = useState<CompletedCall[]>([]);
  const [selectedSavedCall, setSelectedSavedCall] = useState("");
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");
  const [selected, setSelected] = useState<AbandonedCart | null>(null);
  const [history, setHistory] = useState<TranscriptMessage[]>([]);
  const [callId, setCallId] = useState<string>();
  const [audio, setAudio] = useState("");
  const [audioWarning, setAudioWarning] = useState("");
  const [message, setMessage] = useState("");
  const [callError, setCallError] = useState("");
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<"turn" | "finish" | "mic" | null>(null);
  const actionRef = useRef(false);
  const [recording, setRecording] = useState(false);
  const [callLanguage, setCallLanguage] = useState<VoiceLanguageCode>("en-IN");
  const [localizedItems, setLocalizedItems] = useState<{ original: string; translated: string }[]>([]);
  const [completed, setCompleted] = useState(false);
  const [turnCount, setTurnCount] = useState(0);
  const [intentTag, setIntentTag] = useState<IntentTag | null>(null);
  const [managerSummary, setManagerSummary] = useState("");
  const sessionRef = useRef(0);
  const requestRef = useRef<AbortController | null>(null);
  const historyRequestRef = useRef<AbortController | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transcriptEnd = useRef<HTMLDivElement>(null);

  const releaseMic = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  const loadDashboard = useCallback(async (signal?: AbortSignal): Promise<{ carts: AbandonedCart[]; analytics: RecoveryAnalytics }> => {
    const timeout = AbortSignal.timeout(30000);
    const response = await fetch("/api/carts", { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, headers: { Authorization: `Bearer ${token}` } });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not load carts.");
    return result;
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setCarts(result.carts);
          setAnalytics(result.analytics);
          setPageError("");
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setPageError(requestError(error, "Could not load carts."));
      })
      .finally(() => { if (!controller.signal.aborted) setLoadingCarts(false); });
    return () => controller.abort();
  }, [loadDashboard]);

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [history, busy]);

  useEffect(() => () => {
    sessionRef.current++;
    requestRef.current?.abort();
    historyRequestRef.current?.abort();
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    releaseMic();
  }, [releaseMic]);

  async function sendTurn(
    cart: AbandonedCart,
    previous: TranscriptMessage[],
    currentCallId: string | undefined,
    input: { text?: string; audio?: Blob },
    session: number,
    language: VoiceLanguageCode,
  ) {
    if (actionRef.current) return;
    actionRef.current = true;
    setBusy(true);
    setActivity("turn");
    setCallError("");
    const controller = new AbortController();
    requestRef.current = controller;
    const form = new FormData();
    form.append("cartId", cart.id);
    form.append("history", JSON.stringify(previous));
    form.append("languageCode", language);
    if (currentCallId) form.append("callId", currentCallId);
    if (input.text) form.append("userText", input.text);
    if (input.audio) form.append("audio", input.audio, "recording");
    try {
      const response = await fetch("/api/call/turn", { method: "POST", body: form, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(250000)]), headers: { Authorization: `Bearer ${token}` } });
      if (response.status === 413) throw new Error("Recording is too large. Please record a shorter response.");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not complete the call.");
      if (sessionRef.current !== session) return;
      const turn: TurnResult = result;
      setCallId(turn.callId);
      setHistory([
        ...previous,
        ...(turn.userText ? [{ role: "user" as const, text: turn.userText }] : []),
        { role: "assistant", text: turn.replyText },
      ]);
      setAudio(turn.audioBase64 || "");
      setAudioWarning(turn.audioWarning || "");
      setCompleted(turn.completed);
      setTurnCount(turn.turnCount);
      if (turn.completed) {
        setIntentTag(turn.intentTag ?? null);
        setManagerSummary(turn.managerSummary ?? "");
      }
      if (turn.localizedCartSummary) setLocalizedItems(turn.localizedCartSummary);
      setMessage("");
      setCarts((current) => current.map((item) => item.id === cart.id ? { ...item, status: turn.outcome } : item));
      try {
        const dashboard = await loadDashboard(controller.signal);
        if (!controller.signal.aborted) {
          setCarts(dashboard.carts);
          setAnalytics(dashboard.analytics);
          setPageError("");
        }
      } catch (error) {
        if (!controller.signal.aborted) setPageError(error instanceof Error ? error.message : "Could not refresh analytics.");
      }
    } catch (error) {
      if (!controller.signal.aborted && sessionRef.current === session) {
        setCallError(requestError(error, "Could not complete the call."));
      }
    } finally {
      actionRef.current = false;
      if (sessionRef.current === session) { setBusy(false); setActivity(null); }
    }
  }

  function startCall(cart: AbandonedCart) {
    if (actionRef.current || selected) return;
    const session = ++sessionRef.current;
    setSelected(cart);
    setHistory([]);
    setCallId(undefined);
    setAudio("");
    setAudioWarning("");
    setMessage("");
    setCallError("");
    const language = isVoiceLanguage(cart.preferred_language) ? cart.preferred_language : "en-IN";
    setCallLanguage(language);
    setLocalizedItems([]);
    setCompleted(false);
    setTurnCount(0);
    setIntentTag(null);
    setManagerSummary("");
    void sendTurn(cart, [], undefined, {}, session, language);
  }

  async function closeCall() {
    if (actionRef.current || busy || recording) return;
    if (callId && selected && !completed) {
      actionRef.current = true;
      setBusy(true);
      setActivity("finish");
      setCallError("");
      try {
        const response = await fetch("/api/call/finish", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ cartId: selected.id, callId, languageCode: callLanguage }),
          signal: AbortSignal.timeout(100000),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Could not finish the call.");
        setIntentTag(result.intentTag);
        setManagerSummary(result.summary);
        setCompleted(true);
        try {
          const dashboard = await loadDashboard();
          setCarts(dashboard.carts);
          setAnalytics(dashboard.analytics);
          setPageError("");
        } catch (error) {
          setPageError(error instanceof Error ? error.message : "Could not refresh analytics.");
        }
      } catch (error) {
        setCallError(requestError(error, "Could not finish the call."));
      } finally {
        actionRef.current = false;
        setBusy(false);
        setActivity(null);
      }
      return;
    }
    sessionRef.current++;
    requestRef.current?.abort();
    if (recorderRef.current?.state === "recording") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    releaseMic();
    setRecording(false);
    setBusy(false);
    setSelected(null);
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    if (!selected || actionRef.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setCallError("Microphone recording is not supported in this browser.");
      return;
    }
    const session = sessionRef.current;
    actionRef.current = true;
    setCallError("");
    setBusy(true);
    setActivity("mic");
    try {
      const stream = await requestMicrophone(() => navigator.mediaDevices.getUserMedia({ audio: true }));
      if (sessionRef.current !== session) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      const chunks: Blob[] = [];
      let failed = false;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onerror = () => {
        failed = true;
        setCallError("Recording failed. Please try again.");
        setRecording(false);
        releaseMic();
      };
      recorder.onstop = () => {
        releaseMic();
        recorderRef.current = null;
        if (sessionRef.current !== session) return;
        setRecording(false);
        if (failed) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (!blob.size) {
          setCallError("No audio was recorded. Please try again.");
          return;
        }
        if (blob.size > 3 * 1024 * 1024) {
          setCallError("Recording is too large. Please record a shorter response.");
          return;
        }
        void sendTurn(selected, history, callId, { audio: blob }, session, callLanguage);
      };
      recorder.start();
      setRecording(true);
      timerRef.current = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 25000);
    } catch (error) {
      releaseMic();
      if (sessionRef.current === session) {
        setCallError(error instanceof DOMException && (error.name === "NotAllowedError" || error.name === "PermissionDeniedError")
          ? "Microphone permission was denied. Allow microphone access in your browser and try again."
          : error instanceof Error ? `Microphone error: ${error.message}` : "Could not access the microphone.");
      }
    } finally {
      actionRef.current = false;
      if (sessionRef.current === session) { setBusy(false); setActivity(null); }
    }
  }

  async function openHistory(cart: AbandonedCart) {
    historyRequestRef.current?.abort();
    const controller = new AbortController();
    historyRequestRef.current = controller;
    setHistoryCart(cart);
    setSavedCalls([]);
    setSelectedSavedCall("");
    setHistoryError("");
    setHistoryLoading(true);
    try {
      const response = await fetch(`/api/call/history?cartId=${encodeURIComponent(cart.id)}`, {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      });
      const result: { calls?: CompletedCall[]; error?: string } = await response.json();
      if (!response.ok || !result.calls) throw new Error(result.error || "Could not load call history.");
      if (!controller.signal.aborted) {
        setSavedCalls(result.calls);
        setSelectedSavedCall(result.calls[0]?.id ?? "");
      }
    } catch (error) {
      if (!controller.signal.aborted) setHistoryError(requestError(error, "Could not load call history."));
    } finally {
      if (!controller.signal.aborted) setHistoryLoading(false);
    }
  }

  function closeHistory() {
    historyRequestRef.current?.abort();
    setHistoryCart(null);
  }

  const filteredCarts = filter === "all" ? carts : carts.filter((cart) => cart.status === filter);
  const savedCall = savedCalls.find((call) => call.id === selectedSavedCall);

  async function signOut() {
    if (!supabaseBrowser) return;
    const { error } = await supabaseBrowser.auth.signOut();
    if (error) setPageError("Could not sign out. Please try again.");
  }

  return (
    <main>
      <header className="topbar">
        <div className="topbar-inner">
          <Link className="brand" href="/" aria-label="CartVoice home"><span className="brand-mark"><Icon name="spark" size={20} /></span><span>cart<span className="brand-accent">voice</span><small>RECOVERY STUDIO</small></span></Link>
          <div className="topbar-right"><span className="demo-badge"><span /> DEMO WORKSPACE</span><button className="signout-button" onClick={() => void signOut()}>Sign out</button><span className="avatar">CV</span></div>
        </div>
      </header>

      <div className="container">
        <div className="breadcrumb">WORKSPACE <span>/</span> OVERVIEW</div>
        <section className="hero">
          <div><div className="eyebrow"><Icon name="spark" size={15} /> CONVERSATIONS THAT CONVERT</div><h1>Give every cart<br /><em>a second chance.</em></h1><p>Turn abandoned carts into meaningful conversations with a little help from AI.</p></div>
          <div className="hero-note"><span className="hero-note-icon"><Icon name="phone" size={20} /></span><div><strong>Made for real conversations</strong><p>Reach customers in the language they feel at home in.</p></div></div>
        </section>

        <section className="metrics" aria-label="Cart overview">
          <div className="metric"><span>TOTAL ABANDONED CART VALUE</span><strong>{analytics ? money(Number(analytics.total_value)) : "—"}</strong><small>Across all carts</small></div>
          <div className="metric"><span>TOTAL CALLS COMPLETED</span><strong>{analytics ? analytics.completed_calls : "—"}</strong><small>Finished simulated calls</small></div>
          <div className="metric"><span>CARTS RECOVERED</span><strong>{analytics ? analytics.recovered_count : "—"}</strong><small>{analytics ? money(Number(analytics.recovered_value)) : "—"} customer-reported</small></div>
          <div className="metric"><span>RECOVERY RATE</span><strong>{analytics ? `${analytics.recovery_rate}%` : "—"}</strong><small>Recovered carts / total carts</small></div>
        </section>

        <section className="carts-section">
          <div className="section-heading"><div><div className="eyebrow muted">YOUR OPPORTUNITIES</div><h2>Abandoned carts <span>{carts.length}</span></h2><p>Select a cart to view its call history, or start a simulated call.</p></div><div className="section-tag"><span /> LIVE WORKSPACE</div></div>
          {pageError && <div className="notice error" role="alert">{pageError}</div>}
          <div className="filters" aria-label="Filter carts by status">
            {([
              ["all", "All"], ["pending", "Pending"], ["recovered", "Recovered"], ["callback", "Callback Later"],
            ] as const).map(([value, label]) => <button key={value} type="button" className={`filter-pill ${filter === value ? "selected" : ""}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>CUSTOMER</th><th>LANGUAGE</th><th>CART ITEMS</th><th>TOTAL</th><th>STATUS</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {loadingCarts && <tr><td colSpan={6} className="empty"><Spinner /> Loading your carts...</td></tr>}
                {!loadingCarts && !pageError && filteredCarts.length === 0 && <tr><td colSpan={6} className="empty">{carts.length ? "No carts match this filter." : "No abandoned carts yet."}</td></tr>}
                {filteredCarts.map((cart) => <tr key={cart.id} className="cart-row" onClick={() => void openHistory(cart)}>
                  <td><div className="customer"><span className="customer-avatar">{cart.customer_name.split(" ").map((word) => word[0]).slice(0, 2).join("")}</span><div><button type="button" className="history-link" onClick={(event) => { event.stopPropagation(); void openHistory(cart); }}>{cart.customer_name}</button><small>{cart.phone}</small></div></div></td>
                  <td><span className="language-badge">{languageLabel(cart.preferred_language)}</span></td>
                  <td><div className="item-list">{cart.items.map((item, index) => <span key={`${item.name}-${index}`}>{item.name} <small>× {item.qty}</small></span>)}</div></td>
                  <td className="total">{money(Number(cart.cart_total))}</td>
                  <td><span className={`status status-${cart.status}`}><i />{cart.status}</span>{analytics?.latest_intents[cart.id] && <div className="cart-intent"><IntentBadge tag={analytics.latest_intents[cart.id]!} /></div>}</td>
                  <td><button className="call-button" disabled={busy || !!selected || !!historyCart} onClick={(event) => { event.stopPropagation(); startCall(cart); }}>{busy && selected?.id === cart.id ? <Spinner /> : <Icon name="phone" size={15} />} Start Voice Call <Icon name="arrow" size={14} /></button></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="table-footer"><span>Showing {filteredCarts.length} {filteredCarts.length === 1 ? "cart" : "carts"}</span><span>POWERED BY SARVAM AI <Icon name="spark" size={13} /></span></div>
        </section>
        <footer><span>Thoughtful follow-ups, better outcomes.</span><span>BUILT FOR THE SARVAM AI YEAR-END HACKATHON</span></footer>
      </div>

      {selected && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) void closeCall(); }}>
        <section className="call-panel" role="dialog" aria-modal="true" aria-labelledby="call-title">
          <div className="panel-header"><div className="panel-title"><span className="panel-icon"><Icon name="phone" size={19} /></span><div><div className="panel-kicker"><span /> SIMULATED CALL</div><h2 id="call-title">{selected.customer_name}</h2><p>{languageLabel(selected.preferred_language)} · {money(Number(selected.cart_total))} cart</p></div></div><button className="icon-button" aria-label={completed ? "Close call" : "End call"} disabled={busy || recording} onClick={() => void closeCall()}><Icon name="close" /></button></div>
          <div className="simulation-note"><Icon name="spark" size={16} /><span>This is a simulation. No phone call or payment link is sent.</span></div>
          {!isVoiceLanguage(selected.preferred_language) && <div className="simulation-note" role="status">Assamese voice is unavailable. This call starts in English; choose another supported voice below.</div>}
          <div className="call-language"><label htmlFor="call-language">CALL LANGUAGE</label><select id="call-language" value={callLanguage} disabled={busy || recording || completed} onChange={(event) => {
            if (isVoiceLanguage(event.target.value)) {
              setCallLanguage(event.target.value);
              setLocalizedItems([]);
              setAudio("");
              setAudioWarning("");
            }
          }}>{Object.entries(languages).filter(([, language]) => language.speaker !== null).map(([code, language]) => <option key={code} value={code}>{language.label}{language.nativeName !== language.label ? ` / ${language.nativeName}` : ""}</option>)}</select><small>Applies to your next response · {turnCount}/8 turns used</small></div>
          {localizedItems.length > 0 && <div className="localized-cart"><strong>CART ITEMS</strong>{localizedItems.map((item, index) => <div key={`${item.original}-${index}`}>{item.original}{item.translated !== item.original && <span> · {item.translated}</span>}</div>)}</div>}
          <div className="transcript" aria-live="polite">
            <div className="transcript-label">CONVERSATION STARTED</div>
            {history.map((entry, index) => <div key={index} className={`message-row ${entry.role}`}><span className="message-avatar">{entry.role === "assistant" ? <Icon name="spark" size={15} /> : "YOU"}</span><div><span className="message-author">{entry.role === "assistant" ? "CARTVOICE ASSISTANT" : "CUSTOMER"}</span><div className="bubble">{entry.text}</div></div></div>)}
            {busy && <div className="thinking"><Spinner /> {activity === "finish" ? "Ending your call..." : activity === "mic" ? "Opening microphone..." : history.length ? "Preparing a response..." : "Connecting your conversation..."}</div>}
            <div ref={transcriptEnd} />
          </div>
          <div className="panel-bottom">
            {completed && <div className="call-result"><strong>CALL COMPLETE</strong>{intentTag && <IntentBadge tag={intentTag} />}<p>{managerSummary}</p></div>}
            {audio && <div className="audio-wrap"><span>ASSISTANT VOICE</span><audio key={history.length} controls autoPlay src={`data:audio/mpeg;base64,${audio}`}>Your browser does not support audio playback.</audio></div>}
            {audioWarning && <div className="notice warning" role="status">{audioWarning}</div>}
            {callError && <div className="notice error" role="alert">{callError}{!callId && <button className="retry" onClick={() => void sendTurn(selected, [], undefined, {}, sessionRef.current, callLanguage)}>Retry</button>}</div>}
            <form className="composer" onSubmit={(event) => { event.preventDefault(); const text = message.trim(); if (text && !busy && !recording && !completed) void sendTurn(selected, history, callId, { text }, sessionRef.current, callLanguage); }}>
              <input aria-label="Type your response" placeholder="Type a response..." value={message} onChange={(event) => setMessage(event.target.value)} disabled={busy || recording || !callId || completed} maxLength={2500} />
              <button type="button" className={`mic-button ${recording ? "active" : ""}`} aria-label={recording ? "Stop recording" : "Record a response"} title={recording ? "Stop recording" : "Record a response"} disabled={busy || !callId || completed} onClick={() => void toggleRecording()}>{activity === "mic" ? <Spinner /> : <Icon name="mic" size={19} />}</button>
              <button className="send-button" type="submit" disabled={busy || recording || !callId || completed || !message.trim()} aria-label="Send response">{activity === "turn" && history.length > 0 ? <Spinner /> : <Icon name="send" size={18} />}</button>
            </form>
            <div className="composer-hint">{completed ? "This demo call has ended." : recording ? "Recording... tap the mic to send (25 seconds max)" : "Respond as the customer by typing or using your microphone."}</div>
            <button type="button" className="end-call-button" disabled={busy || recording || (!callId && !completed)} onClick={() => void closeCall()}>{activity === "finish" ? <><Spinner /> Ending call...</> : completed ? "Close" : "End call"}</button>
          </div>
        </section>
      </div>}
      {historyCart && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeHistory(); }}>
        <section className="call-panel history-panel" role="dialog" aria-modal="true" aria-labelledby="history-title">
          <div className="panel-header"><div className="panel-title"><span className="panel-icon"><Icon name="phone" size={19} /></span><div><div className="panel-kicker">CALL HISTORY</div><h2 id="history-title">{historyCart.customer_name}</h2><p>Completed simulated calls</p></div></div><button className="icon-button" aria-label="Close call history" onClick={closeHistory}><Icon name="close" /></button></div>
          {historyLoading ? <div className="history-state" role="status"><Spinner /> Loading call history...</div> : historyError ? <div className="history-state"><div className="notice error" role="alert">{historyError}</div><button className="call-button" onClick={() => void openHistory(historyCart)}>Retry</button></div> : savedCalls.length === 0 ? <div className="history-state">No completed calls for this cart yet.</div> : <>
            <div className="history-select"><label htmlFor="saved-call">COMPLETED CALLS (MOST RECENT 50)</label><select id="saved-call" value={selectedSavedCall} onChange={(event) => setSelectedSavedCall(event.target.value)}>{savedCalls.map((call) => <option key={call.id} value={call.id}>{new Date(call.completed_at).toLocaleString()}</option>)}</select></div>
            {savedCall && <><div className="history-summary"><strong>MANAGER SUMMARY</strong>{savedCall.intent_tag ? <IntentBadge tag={savedCall.intent_tag} /> : <span className="history-muted">Intent unavailable</span>}<p>{savedCall.summary || "Summary unavailable."}</p>{savedCall.discount_offered && <p><strong>Saved offer:</strong> {savedCall.discount_offered}</p>}</div>
              <div className="transcript"><div className="transcript-label">SAVED TRANSCRIPT</div>{savedCall.transcript.length === 0 ? <div className="history-state">No transcript was saved for this call.</div> : savedCall.transcript.map((entry, index) => <div key={index} className={`message-row ${entry.role}`}><span className="message-avatar">{entry.role === "assistant" ? <Icon name="spark" size={15} /> : "YOU"}</span><div><span className="message-author">{entry.role === "assistant" ? "CARTVOICE ASSISTANT" : "CUSTOMER"}</span><div className="bubble">{entry.text}</div></div></div>)}</div></>}
          </>}
        </section>
      </div>}
    </main>
  );
}
