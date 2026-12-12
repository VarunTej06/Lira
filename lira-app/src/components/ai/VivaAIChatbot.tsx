import type React from 'react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Space } from '../../types/space';
import type { Issue } from '../../types/issue';
import { getAiProvider, getOpenAiConfig, getConfirmWrites, type AiProvider } from '../../services/aiAgentService';
import { VivaComposer, VivaHeader, VivaLauncher, VivaMessages } from './VivaParts';
import { useVivaPanel } from './useVivaPanel';
import { VivaSettings } from './VivaSettings';
import { useVivaChat } from './useVivaChat';
import { AnimatePresence, motion } from '../common/motionPresets';

interface VivaAIChatbotProps {
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
  activeSpace: Space | undefined;
  spaces: Space[];
  onSelectIssue?: (issue: Issue) => void;
  /** Prompt to send as soon as the chat opens (e.g. from the app launcher). */
  initialPrompt?: string | null;
  onClearInitialPrompt?: () => void;
}

export const VivaAIChatbot: React.FC<VivaAIChatbotProps> = ({
  isOpen, onClose, onToggle, activeSpace, spaces, onSelectIssue, initialPrompt, onClearInitialPrompt,
}) => {
  const navigate = useNavigate();
  const [maximized, setMaximized] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  // Chosen in the settings but also shown in the header and used when sending, so they live here
  const [provider, setProvider] = useState<AiProvider>(getAiProvider());
  const [oai, setOai] = useState(getOpenAiConfig());
  const [confirmWrites, setConfirmWrites] = useState(getConfirmWrites());
  const chat = useVivaChat({ activeSpace, spaces, confirmWrites, isOpen, initialPrompt, onClearInitialPrompt });

  const { messagesEnd, inputBox } = useVivaPanel({ isOpen, showSettings, maximized, setMaximized, onClose, messages: chat.messages, loading: chat.loading, proposals: chat.proposals });

  const panelStyle: React.CSSProperties = maximized
    ? { width: 'min(700px, calc(100vw - 2.5rem))', height: 'min(720px, calc(100vh - 7.5rem))' }
    : { width: '420px', height: 'min(540px, calc(100vh - 8.5rem))' };
  // The panel grows out of / shrinks back into the round launcher: origin = launcher centre,
  // which sits 25px left of the panel's right edge and 35px below its bottom edge.
  const panelOrigin = 'calc(100% - 25px) calc(100% + 35px)';

  return (
    <>
      <VivaLauncher isOpen={isOpen} onToggle={onToggle} />

      <AnimatePresence>
        {isOpen && (
          <motion.div
            key="viva-panel"
            role="dialog"
            aria-label="Viva AI"
            initial={{ opacity: 0, scale: 0.2, y: 50 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.2, y: 50, transition: { duration: 0.22, ease: [0.5, 0, 0.75, 0] } }}
            transition={{ type: 'spring', stiffness: 340, damping: 28, mass: 0.9 }}
            style={{ ...panelStyle, transformOrigin: panelOrigin }}
            className="fixed bottom-20 right-5 z-50 max-w-[calc(100vw-2.5rem)] bg-white border border-lira-border rounded-3xl overflow-hidden flex flex-col font-sans ring-1 ring-black/10 transition-[width,height] duration-300 ease-[cubic-bezier(.4,0,.2,1)]"
          >
            <VivaHeader
              provider={provider} model={oai.model} spaceCount={spaces.length} showSettings={showSettings} maximized={maximized}
              onToggleSettings={() => setShowSettings(v => !v)} onClear={chat.clear} onToggleMaximize={() => setMaximized(v => !v)} onClose={onClose}
            />

            {showSettings ? (
              <VivaSettings
                spaces={spaces} activeSpace={activeSpace} maximized={maximized} onBack={() => setShowSettings(false)}
                provider={provider} setProvider={setProvider} oai={oai} setOai={setOai} confirmWrites={confirmWrites} setConfirmWrites={setConfirmWrites}
              />
            ) : (
              <>
                <VivaMessages chat={chat} maximized={maximized} endRef={messagesEnd} onOpenDashboard={id => navigate(`/dashboards/${id}`)} onSelectIssue={onSelectIssue} />
                <VivaComposer inputRef={inputBox} input={chat.input} loading={chat.loading} maximized={maximized} setInput={chat.setInput} onSend={chat.send} />
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
