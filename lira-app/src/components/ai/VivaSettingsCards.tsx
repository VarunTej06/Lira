import { useState, type Dispatch, type SetStateAction } from 'react';
import { Cpu, Database, Key } from 'lucide-react';
import { SpaceIcon } from '../common/SpaceIcon';
import type { Space } from '../../types/space';
import type { AiProvider, getOpenAiConfig } from '../../services/aiAgentService';

export const CARD = 'bg-white border border-lira-border rounded-2xl p-3';
export const HEADING = 'text-xs font-bold uppercase tracking-wide';
const FIELD = 'w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2';

/** The spaces Viva can read and write; the open one is highlighted. */
export function ConnectedSpacesCard({ spaces, activeSpace }: { spaces: Space[]; activeSpace: Space | undefined }) {
  return (
    <div className={CARD}>
      <div className="flex items-center gap-2 mb-2"><Database className="w-3.5 h-3.5 text-lira-blue" /><span className={HEADING}>Connected spaces ({spaces.length})</span></div>
      <div className="flex flex-wrap gap-1.5">
        {spaces.map(s => (
          <span key={s.id} className={`px-2 py-0.5 rounded-lg text-3xs font-semibold border flex items-center gap-1 ${s.id === activeSpace?.id ? 'bg-lira-blue-light text-lira-blue border-lira-border' : 'bg-gray-100 text-gray-700 border-gray-200'}`}>
            <SpaceIcon icon={s.icon} className="w-3 h-3" /><span>{s.name}</span><span className="font-mono text-gray-400">[{s.key}]</span>
          </span>
        ))}
      </div>
    </div>
  );
}

type OpenAiConfig = ReturnType<typeof getOpenAiConfig>;

interface ModelCardProps {
  hosted: boolean;
  provider: AiProvider;
  setProvider: (p: AiProvider) => void;
  oai: OpenAiConfig;
  setOai: Dispatch<SetStateAction<OpenAiConfig>>;
}

/** Which model answers, and the address, name and key of an OpenAI-compatible server when that is chosen. */
export function ModelCard({ hosted, provider, setProvider, oai, setOai }: ModelCardProps) {
  return (
    <div className={`${CARD} space-y-2`}>
      <div className="flex items-center gap-1.5"><Cpu className="w-3.5 h-3.5 text-lira-blue" /><label htmlFor="viva-provider" className={HEADING}>Model</label></div>
      <select id="viva-provider" value={provider} onChange={e => setProvider(e.target.value as AiProvider)} className="w-full text-xs border border-gray-300 rounded-xl px-2.5 py-2 bg-white">
        <option value="local">Built-in engine (no network)</option>
        {hosted && <option value="server">Liraspaces server (the model your administrator allowed)</option>}
        {!hosted && <option value="gemini">Google Gemini</option>}
        {!hosted && <option value="openai">OpenAI-compatible server (Ollama, LM Studio, ...)</option>}
      </select>
      {provider === 'openai' && (
        <div className="space-y-2">
          <input aria-label="Base URL" value={oai.baseUrl} onChange={e => setOai({ ...oai, baseUrl: e.target.value })} placeholder="http://localhost:11434/v1" className={FIELD} />
          <input aria-label="Model name" value={oai.model} onChange={e => setOai({ ...oai, model: e.target.value })} placeholder="llama3.1" className={FIELD} />
          <input aria-label="API key" type="password" value={oai.apiKey} onChange={e => setOai({ ...oai, apiKey: e.target.value })} placeholder="API key (not needed for a local server)" className={FIELD} />
        </div>
      )}
      <p className="text-3xs text-lira-muted">Changes to tickets are always made by the built-in engine, so they can be previewed and undone. The model answers questions.</p>
    </div>
  );
}

/** The Gemini key box (local edition only), with a Show / Hide toggle. */
export function GeminiKeyCard({ apiKey, setApiKey }: { apiKey: string; setApiKey: (key: string) => void }) {
  const [showKey, setShowKey] = useState(false);
  return (
    <div className={CARD}>
      <div className="flex items-center gap-1.5 mb-2"><Key className="w-3.5 h-3.5 text-amber-500" /><label htmlFor="viva-settings-gemini-key" className={HEADING}>Gemini API key (used when Google Gemini is the model)</label></div>
      <div className="relative">
        <input
          id="viva-settings-gemini-key"
          type={showKey ? 'text' : 'password'}
          value={apiKey}
          onChange={e => setApiKey(e.target.value)}
          placeholder="AIzaSy… (leave empty to use the built-in local engine)"
          className="w-full text-xs border border-gray-300 rounded-xl pl-2.5 pr-14 py-2 focus:outline-none focus:ring-1 focus:ring-lira-blue"
        />
        <button type="button" onClick={() => setShowKey(v => !v)} className="absolute right-2 top-2 text-3xs text-lira-muted hover:text-lira-text cursor-pointer">{showKey ? 'Hide' : 'Show'}</button>
      </div>
    </div>
  );
}
