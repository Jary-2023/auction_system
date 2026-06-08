import { memo } from 'react';
import { SmilePlus } from 'lucide-react';
import { AppButton } from '@/components/common/AppButton';
import type { AuctionComment } from '@/types/interaction';

function formatDateTime(value: string) {
  return new Date(value).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface ChatPanelProps {
  comments: AuctionComment[];
  chatText: string;
  submittingComment: boolean;
  onChatTextChange: (value: string) => void;
  onSend: () => void;
}

export const ChatPanel = memo(function ChatPanel({
  comments,
  chatText,
  submittingComment,
  onChatTextChange,
  onSend,
}: ChatPanelProps) {
  return (
    <div className="rounded-[20px] bg-transparent text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.75)]">
      <div className="max-h-[33vh] space-y-1.5 overflow-y-auto pr-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {comments.length ? comments.map((item) => (
          <div key={item.id} className="rounded-2xl bg-black/18 px-2.5 py-1.5 backdrop-blur-[6px]">
            <div className="flex items-start gap-1.5 text-[12px] leading-[1.25] text-white/90">
              <span className="shrink-0 font-semibold text-white">{item.user?.name || 'User'}:</span>
              <p className="min-w-0 flex-1 break-words">{item.content}</p>
              <span className="shrink-0 pt-[1px] text-[10px] text-white/45">{formatDateTime(item.createdAt)}</span>
            </div>
          </div>
        )) : <div className="text-xs text-white/65">No chat yet.</div>}
      </div>

      <div className="mt-2 flex gap-2">
        <input
          className="h-8 min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/18 px-3 text-[12px] text-white outline-none placeholder:text-white/35"
          placeholder="说点什么"
          value={chatText}
          onChange={(event) => onChatTextChange(event.target.value)}
        />
        <button type="button" className="grid h-8 w-8 place-items-center rounded-2xl bg-black/18 text-white/70">
          <SmilePlus className="h-4 w-4" />
        </button>
        <AppButton className="h-8 shrink-0 whitespace-nowrap rounded-2xl px-3 text-[12px]" onClick={onSend} disabled={submittingComment}>
          {submittingComment ? '...' : '发送'}
        </AppButton>
      </div>
    </div>
  );
});
