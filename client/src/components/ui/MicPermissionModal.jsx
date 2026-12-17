import { useEffect, useState } from 'react';
import { CloseIcon, MicIcon } from '@/components/icons/index.js';
import { DialogModal } from '@/components/ui/DialogModal.jsx';
import { PushButton } from '@/components/ui/PushButton.jsx';
import { watchMicPermission } from '@/net/voice/micStream.js';
import { retryVoiceMic } from '@/net/voiceClient.js';
import { useRoomStore } from '@/store/useRoomStore.js';

const TITLES = {
  denied: 'Allow microphone access',
  not_found: 'No microphone found',
  no_input: 'Microphone has no input',
  unavailable: 'Turn on your microphone'
};

export function MicPermissionModal() {
  const voiceCall = useRoomStore((s) => Boolean(s.currentRoom?.settings?.voiceCall));
  const isBotMatch = useRoomStore((s) => Boolean(s.currentRoom?.isBotMatch));
  const myId = useRoomStore((s) => s.myId);
  const hostMutedSelf = useRoomStore((s) => Boolean(myId && s.voice.hostMutedIds?.[myId]));
  const micError = useRoomStore((s) => s.voice.micError);
  const micPromptDismissed = useRoomStore((s) => s.voice.micPromptDismissed);
  const dismissMicPrompt = useRoomStore((s) => s.dismissMicPrompt);

  const [busy, setBusy] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);

  const open = Boolean(voiceCall && !isBotMatch && !hostMutedSelf && micError && !micPromptDismissed);

  useEffect(() => {
    if (!open) {
      setBusy(false);
      setRetryFailed(false);
      return undefined;
    }
    const stopWatch = watchMicPermission(() => {
      retryVoiceMic();
    });
    return () => {
      stopWatch();
    };
  }, [open]);

  if (!open) return null;

  const isDenied = micError === 'denied';
  const title = TITLES[micError] || TITLES.unavailable;
  const retryHint = isDenied
    ? 'Turn on microphone in site settings'
    : 'Check your microphone device';

  async function handleRetry() {
    if (busy) return;
    setBusy(true);
    setRetryFailed(false);
    const ok = await retryVoiceMic();
    setBusy(false);
    if (!ok) setRetryFailed(true);
  }

  return (
    <DialogModal
      open={open}
      onClose={busy ? undefined : dismissMicPrompt}
      dismissOnBackdrop={false}
      zClass="z-50"
      ariaLabel={title}
    >
      <button
        type="button"
        aria-label="Close"
        disabled={busy}
        onClick={dismissMicPrompt}
        className="absolute top-3 right-3 w-7 h-7 rounded-full flex items-center justify-center text-[#1E202B]/45 hover:text-[#1E202B] cursor-pointer outline-none active:scale-90 transition-transform"
      >
        <CloseIcon className="w-4 h-4" />
      </button>

      <MicIcon muted strokeWidth={1.5} className="w-11 h-11 mland:w-9 mland:h-9 text-[#1E202B]" />

      <div className="flex flex-col items-center gap-1">
        <span className="text-[19px] mland:text-[17px] font-medium tracking-tight leading-tight text-[#1E202B]">
          {title}
        </span>
        {retryFailed && (
          <span className="text-[12.5px] font-medium leading-snug text-[#FF3B30]">
            {retryHint}
          </span>
        )}
      </div>

      <div className="w-full">
        <PushButton
          color="blue"
          disabled={busy}
          keepOpacity
          immediate
          onClick={handleRetry}
        >
          Turn On
        </PushButton>
      </div>
    </DialogModal>
  );
}
