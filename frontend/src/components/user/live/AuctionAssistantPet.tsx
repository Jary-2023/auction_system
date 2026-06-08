import assistantDemoGif from '@/assets/assistant/assistant-demo.gif';

type AuctionAssistantPetProps = {
  open: boolean;
  sessionCount: number;
};

export function AuctionAssistantPet(props: AuctionAssistantPetProps) {
  const bubbleText = props.open
    ? '\u76f4\u64ad\u52a9\u624b\u5728\u966a\u4f60'
    : props.sessionCount
      ? '\u70b9\u51fb\u67e5\u770b\u8bb2\u89e3'
      : '\u7b49\u5f85\u672c\u573a\u8bb2\u89e3';

  return (
    <div className="pointer-events-none relative flex flex-col items-center">
      <style>{`
        @keyframes petFloat {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-8px); }
        }
        @keyframes petGlow {
          0%, 100% { opacity: 0.88; transform: scale(1); }
          50% { opacity: 1; transform: scale(1.04); }
        }
      `}</style>

      <div
        className="mb-2 max-w-[150px] rounded-full border border-white/25 bg-[linear-gradient(180deg,rgba(17,21,40,0.9),rgba(8,12,28,0.84))] px-3 py-1.5 text-center text-[10px] font-medium leading-4 text-white shadow-[0_12px_28px_rgba(12,18,36,0.34)] backdrop-blur-md"
        style={{ animation: 'petGlow 2.2s ease-in-out infinite' }}
      >
        {bubbleText}
      </div>

      <div className="relative h-[150px] w-[128px]" style={{ animation: 'petFloat 2.8s ease-in-out infinite' }}>
        <div className="absolute inset-x-2 bottom-1 top-7 rounded-[36px] bg-[radial-gradient(circle,rgba(158,196,255,0.24),rgba(255,206,229,0.2)_52%,transparent_80%)] blur-[14px]" />
        <img
          src={assistantDemoGif}
          alt="auction assistant pet"
          className="absolute left-1/2 top-1/2 h-[124px] w-[124px] -translate-x-1/2 -translate-y-1/2 object-contain"
          draggable={false}
        />
      </div>
    </div>
  );
}
