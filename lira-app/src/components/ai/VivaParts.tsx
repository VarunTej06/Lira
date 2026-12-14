import type React from 'react';
import { X, Send, Trash2, Maximize2, Minimize2, Settings } from 'lucide-react';
import { LiraAIAvatar } from './LiraAIAvatar';
import { motion } from '../common/motionPresets';
import type { AiProvider } from '../../services/aiAgentService';
import type { Issue } from '../../types/issue';
import { ChatBubble } from './ChatBubble';
import type { useVivaChat } from './useVivaChat';

const MODEL_LABEL = (provider: AiProvider, model: string) => ({ local: 'Local engine', gemini: 'Gemini-powered', server: 'Liraspaces server', openai: `Model: ${model}` }[provider]);

const HeaderButton: React.FC<{ title: string; onClick: () => void; active?: boolean; children: React.ReactNode }> = ({ title, onClick, active, children }) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={title}
    className={`p-2 rounded-xl transition-all cursor-pointer active:scale-95 ${active ? 'text-amber-300 bg-white/15 ring-1 ring-amber-400/40' : 'text-white/60 hover:text-white hover:bg-white/10'}`}
  >
    {children}
  </button>
);

/** The round launcher at the bottom right, with its "Ask Viva AI" hint while the chat is closed. */
export function VivaLauncher({ isOpen, onToggle }: { isOpen: boolean; onToggle: () => void }) {
  return (
    <div className="fixed bottom-5 right-5 z-40 select-none">
      <div className="relative group">
        <button
          type="button"
          onClick={onToggle}
          className={`relative rounded-2xl flex items-center justify-center p-0 cursor-pointer transition-all duration-300 active:scale-95 ${isOpen ? 'ring-2 ring-lira-blue rotate-6' : ''}`}
          title="Viva AI"
          aria-label="Toggle Viva AI chat"
        >
          <LiraAIAvatar size={50} />
          <span className="absolute -bottom-1 -right-1 flex h-3.5 w-3.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-500 border-2 border-white" />
          </span>
        </button>
        {!isOpen && (
          <div className="opacity-0 group-hover:opacity-100 pointer-events-none transition-all duration-200 absolute right-16 top-1/2 -translate-y-1/2 whitespace-nowrap px-3 py-1.5 bg-lira-nav text-white text-xs font-semibold rounded-xl border border-white/10 flex items-center gap-1.5 translate-x-1">
            <span>Ask Viva AI</span>
          </div>
        )}
      </div>
    </div>
  );
}

interface VivaHeaderProps {
  provider: AiProvider;
  model: string;
  spaceCount: number;
  showSettings: boolean;
  maximized: boolean;
  onToggleSettings: () => void;
  onClear: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

/** The dark bar of the chat: who is answering, how many spaces are connected, and the four buttons. */
export function VivaHeader({ provider, model, spaceCount, showSettings, maximized, onToggleSettings, onClear, onToggleMaximize, onClose }: VivaHeaderProps) {
  return (
    <div className="h-[68px] bg-lira-nav text-white flex items-center justify-between px-4 sm:px-5 flex-shrink-0 select-none relative">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="relative flex-shrink-0">
          <LiraAIAvatar size={34} />
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-emerald-400 rounded-full border-2 border-lira-nav" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-sm tracking-tight whitespace-nowrap">Viva AI</span>
            <span className="px-1.5 py-0.5 text-4xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 rounded-full">Read &amp; Write</span>
          </div>
          <p className="text-2xs text-white/75 font-medium truncate mt-0.5">{MODEL_LABEL(provider, model)} · {spaceCount} spaces connected</p>
        </div>
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <HeaderButton title="Settings" active={showSettings} onClick={onToggleSettings}><Settings className="w-4 h-4" /></HeaderButton>
        <HeaderButton title="Clear chat" onClick={onClear}><Trash2 className="w-4 h-4" /></HeaderButton>
        <HeaderButton title={maximized ? 'Restore size' : 'Maximise'} onClick={onToggleMaximize}>{maximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}</HeaderButton>
        <HeaderButton title="Close" onClick={onClose}><X className="w-4 h-4" /></HeaderButton>
      </div>
    </div>
  );
}

/** The "Viva AI is thinking" bubble shown while a reply is on its way. */
export function VivaThinking() {
  return (
    <motion.div initial={{ opacity: 0, y: 12, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 420, damping: 30 }} className="flex items-start gap-2 max-w-[85%] py-1 select-none">
      <div className="flex-shrink-0 mt-0.5"><LiraAIAvatar size={26} /></div>
      <div className="px-3.5 py-2 bg-lira-nav rounded-2xl rounded-tl-md border border-lira-border text-white flex items-center gap-2.5">
        <div className="flex items-center gap-1 py-0.5">
          <span className="w-2 h-2 rounded-full bg-lira-nav-accent animate-typing-dot-1" />
          <span className="w-2 h-2 rounded-full bg-lira-nav-accent animate-typing-dot-2" />
          <span className="w-2 h-2 rounded-full bg-lira-nav-accent animate-typing-dot-3" />
        </div>
        <span className="text-2xs font-medium text-white/80 tracking-wide">Viva AI is thinking…</span>
      </div>
    </motion.div>
  );
}

interface VivaComposerProps {
  inputRef: React.RefObject<HTMLInputElement>;
  input: string;
  loading: boolean;
  maximized: boolean;
  setInput: (value: string) => void;
  onSend: () => void;
}

/** The message box and the Send button at the foot of the chat. */
export function VivaComposer({ inputRef, input, loading, maximized, setInput, onSend }: VivaComposerProps) {
  return (
    <div className="p-3 bg-white border-t border-lira-border flex-shrink-0">
      <form onSubmit={e => { e.preventDefault(); onSend(); }} className={`flex items-center gap-2 mx-auto w-full ${maximized ? 'max-w-3xl' : ''}`}>
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask anything, or tell me what to do (e.g. “Create a bug in Atmos”)…"
          className="flex-1 pl-4 pr-4 py-2.5 text-xs border border-gray-300 rounded-2xl focus:outline-none focus:ring-2 focus:ring-lira-blue/50 focus:border-lira-blue transition-all"
          disabled={loading}
        />
        <button aria-label="Send message" type="submit" disabled={!input.trim() || loading} className="p-2.5 bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue rounded-2xl disabled:opacity-40 transition-all active:scale-95 flex-shrink-0 cursor-pointer" title="Send">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

interface VivaMessagesProps {
  chat: ReturnType<typeof useVivaChat>;
  maximized: boolean;
  endRef: React.RefObject<HTMLDivElement>;
  onOpenDashboard: (id: string) => void;
  onSelectIssue?: (issue: Issue) => void;
}

/** The scrolling list of messages, with the thinking bubble at its end while a reply is on its way. */
export function VivaMessages({ chat, maximized, endRef, onOpenDashboard, onSelectIssue }: VivaMessagesProps) {
  return (
    <div className="flex-1 overflow-y-auto p-4 bg-lira-bg/40">
      <div className={`space-y-4 mx-auto w-full ${maximized ? 'max-w-2xl' : ''}`}>
        {chat.messages.map(msg => (
          <ChatBubble
            key={msg.id} msg={msg} maximized={maximized} onSend={chat.send} onResolve={chat.resolvePending} onUndo={chat.undo}
            onOpenDashboard={onOpenDashboard} onSelectIssue={onSelectIssue} proposal={chat.proposals[msg.id]} proposalActions={chat.proposalActions}
          />
        ))}
        {chat.loading && <VivaThinking />}
        <div ref={endRef} />
      </div>
    </div>
  );
}
