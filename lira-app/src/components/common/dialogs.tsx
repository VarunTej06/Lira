import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, Pencil } from 'lucide-react';
import { AnimatePresence, motion } from './motionPresets';
import { dialogBackdrop, dialogPanel } from './motionPresets';
import { confirmLabelFor, currentRequest, dismissAnswer, finish, subscribe, type Request, type Tone } from './dialogStore';
import { useResetWhen } from '../../hooks/useResetWhen';

const ICON_TONE: Record<Tone, string> = { danger: 'bg-red-100 text-red-600', default: 'bg-lira-blue-light text-lira-blue' };

/** The round icon of a dialog: a pencil for a question with a text box, an "i" for a notice, a warning triangle for a yes/no. */
function KindIcon({ kind }: { kind: Request['kind'] }) {
  if (kind === 'prompt') return <Pencil className="w-5 h-5" />;
  return kind === 'alert' ? <Info className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />;
}

/** The labelled text box of a prompt. */
function PromptField({ req, text, onChange, inputRef }: { req: Extract<Request, { kind: 'prompt' }>; text: string; onChange: (text: string) => void; inputRef: React.RefObject<HTMLInputElement> }) {
  return (
      <div>
        {req.label && <label htmlFor="dialog-input" className="block text-xs font-semibold text-lira-muted mb-1.5 uppercase tracking-wide">{req.label}</label>}
        <input
          id="dialog-input"
          type={req.secret ? 'password' : 'text'}
          autoComplete={req.secret ? 'current-password' : 'off'}
          ref={inputRef}
          value={text}
          onChange={e => onChange(e.target.value)}
          placeholder={req.placeholder}
          className="w-full text-sm border border-lira-border rounded-lg px-3 py-2.5 focus:outline-none focus:border-lira-blue focus:ring-1 focus:ring-lira-blue bg-white text-lira-text"
        />
      </div>
  );
}

/** The dialog being shown (fed by the store), the text of a prompt, and the focus and Escape handling while one is open. */
function useDialogRequest() {
  // Plain state fed by the store. useSyncExternalStore did not re-render this host after a dialog was answered, which left every
  // dialog (Cancel, Escape, Delete) stuck on screen.
  const [req, setReq] = useState<Request | undefined>(currentRequest);
  useEffect(() => {
    const sync = () => setReq(currentRequest());
    queueMicrotask(sync); // a dialog asked for between the first render and now
    const unsubscribe = subscribe(sync);
    return () => unsubscribe();
  }, []);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useResetWhen([req], () => {
    if (req?.kind === 'prompt') setText(req.defaultValue ?? '');
  });

  useEffect(() => {
    if (!req) return;
    const t = window.setTimeout(() => (req.kind === 'prompt' ? inputRef.current?.select() : confirmRef.current?.focus()), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); finish(req, dismissAnswer(req)); }
    };
    document.addEventListener('keydown', onKey, true); // before any dialog underneath sees Escape
    return () => { window.clearTimeout(t); document.removeEventListener('keydown', onKey, true); };
  }, [req]);

  return { req, text, setText, inputRef, confirmRef };
}

interface DialogButtonsProps {
  req: Request;
  tone: Tone;
  blocked?: boolean;
  confirmRef: React.RefObject<HTMLButtonElement>;
}

/** Cancel (not on a notice), the alternative of a choice, and the confirm button. */
function DialogButtons({ req, tone, blocked, confirmRef }: DialogButtonsProps) {
  return (
    <div className="flex flex-wrap justify-end gap-2 pt-1">
      {req.kind !== 'alert' && (
        <button
          type="button"
          onClick={() => finish(req, dismissAnswer(req))}
          className="px-4 py-2 text-sm font-medium text-lira-muted hover:text-lira-text rounded-lg cursor-pointer whitespace-nowrap"
        >
          {req.cancelLabel ?? 'Cancel'}
        </button>
      )}
      {req.kind === 'choose' && (
        <button type="button" onClick={() => finish(req, 'alt')} data-testid="dialog-alt" className="px-4 py-2 text-sm font-semibold rounded-lg border border-lira-border text-lira-text hover:bg-gray-50 cursor-pointer whitespace-nowrap">
          {req.altLabel}
        </button>
      )}
      <button
        ref={confirmRef}
        type="submit"
        disabled={blocked}
        className={`px-4 py-2 text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          tone === 'danger' ? 'bg-red-600 hover:bg-red-700 text-white' : 'bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue'
        }`}
      >
        {confirmLabelFor(req, tone)}
      </button>
    </div>
  );
}

export const DialogHost: React.FC = () => {
  const { req, text, setText, inputRef, confirmRef } = useDialogRequest();

  const tone: Tone = req?.tone ?? 'default';
  const isPrompt = req?.kind === 'prompt';
  const blocked = isPrompt && req.required && !text.trim();

  const submit = () => {
    if (!req) return;
    if (req.kind === 'prompt') { if (!blocked) finish(req, text.trim()); }
    else finish(req, true);
  };

  return createPortal(
    <AnimatePresence>
      {req && (
        <motion.div
          key="dialog-host"
          {...dialogBackdrop}
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60"
          onMouseDown={e => { if (e.target === e.currentTarget) finish(req, dismissAnswer(req)); }}
        >
          <motion.div
            {...dialogPanel}
            role={req.kind === 'alert' ? 'alertdialog' : 'dialog'}
            aria-modal="true"
            aria-label={req.title}
            className="bg-white rounded-xl border border-lira-border w-full max-w-md overflow-hidden"
          >
            <form onSubmit={e => { e.preventDefault(); submit(); }} className="p-6 space-y-4">
              <div className="flex items-start gap-3">
                <span className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 ${ICON_TONE[tone]}`}>
                  <KindIcon kind={req.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-base font-bold text-lira-text">{req.title}</h2>
                  {req.message && <div className="mt-1 text-sm text-lira-muted whitespace-pre-line leading-relaxed">{req.message}</div>}
                </div>
              </div>

              {req.kind === 'prompt' && <PromptField req={req} text={text} onChange={setText} inputRef={inputRef} />}

              <DialogButtons req={req} tone={tone} blocked={blocked} confirmRef={confirmRef} />
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
