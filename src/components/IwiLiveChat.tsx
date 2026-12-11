import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight, MessageCircle, RotateCcw, Send, X } from 'lucide-react';
import iwiDefaultMascotImg from '@/src/assets/images/iwi_dayak_fullbody.png';
import iwiHijabMascotImg from '@/src/assets/images/iwi_dayak_hijab.png';
import { useAuthRole } from '@/src/context/AuthRoleContext';
import type { PageView } from '@/src/types';
import {
  IWI_PROFILE,
  IWI_QUICK_PROMPTS,
  buildIwiPortalContext,
  detectIwiActionLinks,
  generateLocalIwiReply,
  type IwiActionLink,
} from '@/src/utils/iwiKnowledgeBase';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timeLabel: string;
  actions?: IwiActionLink[];
}

function getCurrentTimeLabel(): string {
  return new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function createWelcomeMessage(): ChatMessage {
  return {
    id: 'iwi-welcome',
    role: 'model',
    text: IWI_PROFILE.welcomeGreeting,
    timeLabel: getCurrentTimeLabel(),
    actions: [
      { label: 'Katalog Layanan PTSP', openServiceSidebar: true },
      { label: 'Kontak & Daftar KUA', page: 'kontak' },
    ],
  };
}

export function IwiLiveChat({
  onNavigate,
  onSelectServiceUnit,
  onOpenServiceSidebar,
}: {
  onNavigate: (view: PageView) => void;
  onSelectServiceUnit: (unitId: string) => void;
  onOpenServiceSidebar: () => void;
}) {
  const {
    officeProfile,
    serviceUnits,
    orgStructureItems,
    newsArticles,
    isMasyarakatLogin,
    portalConfig,
  } = useAuthRole();

  const isHijabMascot = portalConfig.iwiMascotVariant === 'hijab';
  const iwiMascotImg = isHijabMascot ? iwiHijabMascotImg : iwiDefaultMascotImg;
  const iwiMascotAlt = isHijabMascot
    ? 'Maskot IWI Kemenag Murung Raya berjilbab dan berbusana adat Dayak dengan bulu enggang melambai'
    : 'Maskot IWI Kemenag Murung Raya berbusana adat Dayak dan bulu enggang melambai';

  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const portalSnapshot = useMemo(
    () => ({
      officeProfile,
      serviceUnits,
      orgStructureItems,
      newsArticles,
      isMasyarakatLogin,
    }),
    [officeProfile, serviceUnits, orgStructureItems, newsArticles, isMasyarakatLogin]
  );

  const portalContextText = useMemo(
    () => buildIwiPortalContext(portalSnapshot),
    [portalSnapshot]
  );

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isTyping, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen]);

  const handleActionClick = (action: IwiActionLink) => {
    if (action.openServiceSidebar) {
      onOpenServiceSidebar();
    } else if (action.serviceUnitId) {
      onSelectServiceUnit(action.serviceUnitId);
    } else if (action.page) {
      onNavigate(action.page);
    }
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setIsOpen(false);
    }
  };

  const handleResetConversation = () => {
    setMessages([createWelcomeMessage()]);
    setInput('');
    setIsTyping(false);
  };

  const sendMessage = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || isTyping) return;

    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      text: trimmed,
      timeLabel: getCurrentTimeLabel(),
    };

    const historyForApi = messages
      .filter((m) => m.id !== 'iwi-welcome')
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    let replyText = '';

    try {
      const response = await fetch('/api/iwi-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: historyForApi,
          portalContext: portalContextText,
        }),
      });

      const contentType = response.headers.get('content-type') || '';
      if (response.ok && contentType.includes('application/json')) {
        const data = (await response.json()) as { reply?: string };
        if (typeof data.reply === 'string' && data.reply.trim()) {
          replyText = data.reply.trim();
        }
      }
    } catch {
      // Fall back cleanly to live portal knowledge engine below
    }

    if (!replyText) {
      replyText = generateLocalIwiReply(trimmed, portalSnapshot);
    }

    const actions = detectIwiActionLinks(trimmed, replyText, isMasyarakatLogin);

    const iwiMsg: ChatMessage = {
      id: `iwi-${Date.now()}`,
      role: 'model',
      text: replyText,
      timeLabel: getCurrentTimeLabel(),
      actions,
    };

    setMessages((prev) => [...prev, iwiMsg]);
    setIsTyping(false);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const showStarterPrompts = messages.length <= 1 && !isTyping;

  return (
    <>
      {/* Tombol Peluncur Live Chat IWI (Full-body melambai tanpa kotak latar; Desktop: kanan bawah, Mobile: kiri bawah) */}
      {!isOpen && (
        <div className="fixed bottom-3.5 left-3.5 md:left-auto md:bottom-5 md:right-5 z-40">
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label="Buka Live Chat IWI — Informasi dan Wawasan Interaktif"
            className="group relative flex flex-col items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:ring-offset-2 rounded-2xl"
          >
            <img
              src={iwiMascotImg}
              alt={iwiMascotAlt}
              className="h-20 md:h-32 w-auto object-contain drop-shadow-[0_8px_16px_rgba(6,78,59,0.28)] transition-transform duration-200 group-hover:-translate-y-1 group-hover:scale-105 pointer-events-none select-none -mb-2.5 md:-mb-3"
            />
            <span className="inline-flex items-center gap-1.5 px-3 md:px-3.5 py-1.5 rounded-full bg-emerald-950 group-hover:bg-emerald-900 text-white border-2 border-amber-400/90 shadow-lg transition-colors">
              <MessageCircle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="text-[11px] md:text-xs font-extrabold tracking-tight whitespace-nowrap">
                Tanya IWI
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Jendela Live Chat IWI */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="false"
          aria-label="Live Chat IWI — Informasi dan Wawasan Interaktif Kemenag Murung Raya"
          className="fixed bottom-3 right-3 left-3 sm:left-auto sm:bottom-5 sm:right-5 z-50 sm:w-[400px] h-[min(580px,calc(100vh-5.5rem))] flex flex-col rounded-2xl overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl"
        >
          {/* Header Maskot IWI */}
          <header className="bg-emerald-950 text-white px-4 py-3 border-b-2 border-amber-400/80 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl overflow-hidden border-2 border-amber-300/90 bg-gradient-to-b from-amber-50 to-emerald-50 shrink-0 shadow-xs p-0.5">
                <img
                  src={iwiMascotImg}
                  alt="IWI — Maskot Layanan Kemenag Murung Raya"
                  className="w-full h-full object-cover object-top scale-110"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <h2 className="text-sm font-extrabold tracking-tight text-white">
                    {IWI_PROFILE.shortName}
                  </h2>
                  <span className="text-[11px] font-semibold text-amber-300 truncate">
                    Live Chat Resmi
                  </span>
                </div>
                <p className="text-[11px] text-emerald-100/90 font-medium truncate">
                  {IWI_PROFILE.fullName}
                </p>
                <p className="text-[10px] text-emerald-300/85 truncate">
                  Kemenag Kab. Murung Raya
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleResetConversation}
                title="Mulai ulang percakapan"
                aria-label="Mulai ulang percakapan dengan IWI"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900 hover:text-white transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Tutup Live Chat"
                aria-label="Tutup jendela Live Chat IWI"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-emerald-200 hover:bg-emerald-900 hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </header>

          {/* Area Percakapan */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-slate-50/70 dark:bg-slate-950/70">
            {/* Kartu Perkenalan Maskot IWI Full-Body */}
            <div className="rounded-xl bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 px-3.5 py-3 flex items-center gap-3.5">
              <img
                src={iwiMascotImg}
                alt={iwiMascotAlt}
                className="h-28 w-auto object-contain shrink-0 drop-shadow-xs"
              />
              <div className="min-w-0 space-y-1">
                <p className="text-xs font-extrabold text-emerald-950 dark:text-emerald-200">
                  {IWI_PROFILE.shortName} · {IWI_PROFILE.fullName}
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  {IWI_PROFILE.culturalNote}
                </p>
              </div>
            </div>

            {/* Daftar Pesan */}
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}
                >
                  {!isUser && (
                    <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-300 bg-amber-50 shrink-0 mb-0.5">
                      <img
                        src={iwiMascotImg}
                        alt="IWI"
                        className="w-full h-full object-cover object-top scale-125"
                      />
                    </div>
                  )}
                  <div
                    className={`max-w-[82%] space-y-2 ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                        isUser
                          ? 'bg-emerald-800 text-white rounded-br-sm'
                          : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-bl-sm shadow-2xs'
                      }`}
                    >
                      {msg.text}
                      <span
                        className={`block text-[10px] mt-1.5 ${
                          isUser
                            ? 'text-emerald-200/85 text-right'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {isUser ? 'Anda' : 'IWI'} · {msg.timeLabel}
                      </span>
                    </div>

                    {!isUser && msg.actions && msg.actions.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {msg.actions.map((act) => (
                          <button
                            key={act.label}
                            type="button"
                            onClick={() => handleActionClick(act)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:hover:bg-emerald-900/70 border border-emerald-200 dark:border-emerald-800 text-[11px] font-bold text-emerald-900 dark:text-emerald-200 transition-colors"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="w-3 h-3 shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Pilihan Pertanyaan Cepat */}
            {showStarterPrompts && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                  <span>Topik yang sering ditanyakan:</span>
                </p>
                <div className="flex flex-col gap-1.5">
                  {IWI_QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="text-left px-3 py-2 rounded-xl bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 border border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-700 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Indikator Mengetik */}
            {isTyping && (
              <div className="flex items-end gap-2">
                <div className="w-8 h-8 rounded-full overflow-hidden border border-amber-300 bg-amber-50 shrink-0">
                  <img
                    src={iwiMascotImg}
                    alt="IWI sedang mengetik"
                    className="w-full h-full object-cover object-top scale-125"
                  />
                </div>
                <div className="rounded-2xl rounded-bl-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
                  <span>IWI sedang menyiapkan jawaban</span>
                  <span className="inline-flex gap-1" aria-hidden="true">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:120ms]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-bounce [animation-delay:240ms]" />
                  </span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Pesan */}
          <form
            onSubmit={handleSubmit}
            className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              disabled={isTyping}
              placeholder="Tulis pertanyaan untuk IWI..."
              aria-label="Tulis pesan untuk Live Chat IWI"
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!input.trim() || isTyping}
              aria-label="Kirim pesan ke IWI"
              className="w-10 h-10 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}
    </>
  );
}
