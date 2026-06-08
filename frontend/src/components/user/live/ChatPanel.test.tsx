import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ChatPanel } from '@/components/user/live/ChatPanel';

describe('ChatPanel', () => {
  it('allows typing and sending', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const onSend = vi.fn();

    render(
      <ChatPanel
        comments={[]}
        chatText=""
        submittingComment={false}
        onChatTextChange={onChange}
        onSend={onSend}
      />,
    );

    await user.type(screen.getByPlaceholderText('说点什么...'), '你好');
    expect(onChange).toHaveBeenCalled();

    await user.click(screen.getByText('发送'));
    expect(onSend).toHaveBeenCalled();
  });
});
