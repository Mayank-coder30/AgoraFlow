'use client';

import { useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';

const MAX_LENGTH = 4000;

interface MessageInputProps {
  disabled?: boolean;
  onSend: (content: string) => void;
}

export function MessageInput({ disabled = false, onSend }: MessageInputProps) {
  const [value, setValue] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const trimmed = value.trim();
  const canSend = !disabled && trimmed.length > 0 && trimmed.length <= MAX_LENGTH;

  function resizeTextarea(el: HTMLTextAreaElement) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }

  function submit() {
    if (!canSend) return;
    onSend(trimmed);
    setValue('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  }

  return (
    <div className="shrink-0 border-t border-neutral-200 bg-white px-4 py-3 sm:px-5">
      <div className="flex items-end gap-2.5">
        <div className="relative flex-1">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            disabled={disabled}
            maxLength={MAX_LENGTH}
            onChange={(e) => {
              setValue(e.target.value);
              resizeTextarea(e.target);
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              disabled
                ? 'You no longer have access to send messages here'
                : 'Type a message... (Enter to send, Shift+Enter for new line)'
            }
            aria-label="Message input"
            className="w-full resize-none rounded-xl border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          {value.length > 3500 && (
            <span className="mt-1 block text-right text-[11px] tabular-nums text-neutral-400">
              {value.length} / {MAX_LENGTH}
            </span>
          )}
        </div>

        <Button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send message"
          className="h-10 px-4 shrink-0"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </Button>
      </div>
    </div>
  );
}
