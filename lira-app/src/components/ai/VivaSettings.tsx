import { useState, type Dispatch, type SetStateAction } from 'react';
import { Check, FileText, RotateCcw, Shield } from 'lucide-react';
import { CARD, HEADING, ConnectedSpacesCard, GeminiKeyCard, ModelCard } from './VivaSettingsCards';
import { OrgVivaSettings } from './OrgVivaSettings';
import type { Space } from '../../types/space';
import { isHosted } from '../../utils/edition';
import {
  getSystemInstruction, setSystemInstruction, DEFAULT_SYSTEM_INSTRUCTION, getGeminiApiKey, setGeminiApiKey,
  setAiProvider, setOpenAiConfig, setConfirmWrites, type AiProvider, type getOpenAiConfig,
} from '../../services/aiAgentService';

interface Props {
  spaces: Space[];
  activeSpace: Space | undefined;
  maximized: boolean;
  onBack: () => void;
  /** The three choices the chat header and the chat itself also read, so the chat owns them. */
  provider: AiProvider;
  setProvider: (p: AiProvider) => void;
  oai: ReturnType<typeof getOpenAiConfig>;
  setOai: Dispatch<SetStateAction<ReturnType<typeof getOpenAiConfig>>>;
  confirmWrites: boolean;
  setConfirmWrites: (v: boolean) => void;
}

/** Viva's settings: the instruction, which model answers, the keys, and whether to confirm before changing anything. */
export function VivaSettings({ spaces, activeSpace, maximized, onBack, provider, setProvider, oai, setOai, confirmWrites, setConfirmWrites: setConfirm }: Props) {
  const [instruction, setInstruction] = useState(getSystemInstruction());
  const [apiKey, setApiKey] = useState(getGeminiApiKey());
  const [saved, setSaved] = useState(false);
  const hosted = isHosted();

  const save = () => {
    setSystemInstruction(instruction);
    setGeminiApiKey(apiKey.trim());
    setAiProvider(provider);
    setOpenAiConfig(oai);
    setConfirmWrites(confirmWrites);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };
  const resetInstruction = () => { setInstruction(DEFAULT_SYSTEM_INSTRUCTION); setSystemInstruction(DEFAULT_SYSTEM_INSTRUCTION); };

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/70 text-lira-text animate-fade-in">
      <div className="flex items-center justify-between pb-2 border-b border-gray-200">
        <div className="flex items-center gap-2"><Shield className="w-4 h-4 text-lira-blue" /><h3 className="font-bold text-sm">Viva AI settings</h3></div>
        <button type="button" onClick={onBack} className="text-xs text-lira-blue hover:underline font-semibold cursor-pointer">Back to chat →</button>
      </div>

      <ConnectedSpacesCard spaces={spaces} activeSpace={activeSpace} />

      <div className={CARD}>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5"><FileText className="w-3.5 h-3.5 text-lira-blue" /><label htmlFor="viva-settings-instruction" className={HEADING}>System instruction</label></div>
          <button type="button" onClick={resetInstruction} className="text-3xs text-lira-muted hover:text-lira-blue flex items-center gap-1 cursor-pointer"><RotateCcw className="w-3 h-3" /> Reset default</button>
        </div>
        <textarea id="viva-settings-instruction" rows={maximized ? 12 : 8} value={instruction} onChange={e => setInstruction(e.target.value)} className="w-full text-xs font-mono border border-gray-200 rounded-xl p-2.5 bg-gray-50/50 focus:outline-none focus:border-lira-blue leading-relaxed" />
      </div>

      {/* Hosted: the server always waits for Confirm, so the switch would do nothing. */}
      {!hosted && (
        <div className={`${CARD} space-y-2`}>
          <label className="flex items-start gap-2 text-xs cursor-pointer">
            <input type="checkbox" className="mt-0.5" checked={confirmWrites} onChange={e => setConfirm(e.target.checked)} />
            <span><span className={HEADING}>Confirm before changing anything</span><br /><span className="text-lira-muted">Viva shows what it will do and waits for Confirm. Every change can be undone.</span></span>
          </label>
        </div>
      )}

      <ModelCard hosted={hosted} provider={provider} setProvider={setProvider} oai={oai} setOai={setOai} />

      <OrgVivaSettings />

      {!hosted && <GeminiKeyCard apiKey={apiKey} setApiKey={setApiKey} />}

      <button type="button" onClick={save} className="w-full py-2.5 bg-lira-blue hover:bg-lira-blue-hover text-lira-on-blue font-semibold text-xs rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer">
        {saved ? <><Check className="w-4 h-4 text-emerald-300" /> Saved</> : 'Save settings'}
      </button>
    </div>
  );
}
