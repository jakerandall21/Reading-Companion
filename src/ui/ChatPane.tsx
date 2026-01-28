/**
 * Chat Pane Component
 * Displays chat threads and handles message input
 */

import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { SearchThread, ChatMessage } from '../types';

interface ChatPaneProps {
  threads: SearchThread[];
  activeThread: SearchThread | null;
  documentTitle: string;
  isLoading: boolean;
  onSelectThread: (threadId: string) => void;
  onSendMessage: (message: string) => void;
  onArchiveThread: (threadId: string) => void;
}

export const ChatPane: React.FC<ChatPaneProps> = ({
  threads,
  activeThread,
  documentTitle,
  isLoading,
  onSelectThread,
  onSendMessage,
  onArchiveThread,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages]);

  // Focus input when thread changes
  useEffect(() => {
    if (activeThread && inputRef.current) {
      inputRef.current.focus();
    }
  }, [activeThread?.id]);

  const handleSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      if (inputValue.trim() && !isLoading) {
        onSendMessage(inputValue.trim());
        setInputValue('');
      }
    },
    [inputValue, isLoading, onSendMessage]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSubmit(e);
      }
    },
    [handleSubmit]
  );

  const activeThreads = threads.filter((t) => t.status !== 'archived');

  return (
    <div className="chat-pane">
      <div className="chat-header">
        <h2>Theodore</h2>
        <button
          className="history-toggle"
          onClick={() => setShowHistory(!showHistory)}
          aria-label={showHistory ? 'Hide history' : 'Show history'}
        >
          {showHistory ? '✕' : '☰'}
        </button>
      </div>

      {showHistory ? (
        <HistoryPanel
          threads={activeThreads}
          documentTitle={documentTitle}
          activeThreadId={activeThread?.id || null}
          onSelectThread={(id) => {
            onSelectThread(id);
            setShowHistory(false);
          }}
          onArchiveThread={onArchiveThread}
        />
      ) : activeThread ? (
        <ThreadView
          thread={activeThread}
          documentTitle={documentTitle}
          isLoading={isLoading}
          messagesEndRef={messagesEndRef}
        />
      ) : (
        <EmptyState />
      )}

      {!showHistory && activeThread && (
        <form className="chat-input-form" onSubmit={handleSubmit}>
          <textarea
            ref={inputRef}
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask a follow-up question..."
            disabled={isLoading}
            rows={2}
            aria-label="Message input"
          />
          <button
            type="submit"
            disabled={!inputValue.trim() || isLoading}
            aria-label="Send message"
          >
            {isLoading ? '...' : '→'}
          </button>
        </form>
      )}
    </div>
  );
};

/**
 * Thread View - displays messages in active thread
 */
interface ThreadViewProps {
  thread: SearchThread;
  documentTitle: string;
  isLoading: boolean;
  messagesEndRef: React.RefObject<HTMLDivElement>;
}

const ThreadView: React.FC<ThreadViewProps> = ({
  thread,
  documentTitle,
  isLoading,
  messagesEndRef,
}) => {
  return (
    <div className="thread-view">
      <div className="thread-header">
        <div className="highlight-preview">
          <span className="highlight-label">Highlighted:</span>
          <span className="highlight-text">"{thread.highlight.text}"</span>
        </div>
        <div className="highlight-meta">
          Page {thread.highlight.pageNumber} • {documentTitle}
        </div>
      </div>

      <div className="messages-container">
        {thread.messages.map((message) => (
          <MessageBubble key={message.id} message={message} />
        ))}

        {isLoading && (
          <div className="message assistant loading">
            <div className="typing-indicator">
              <span></span>
              <span></span>
              <span></span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>
    </div>
  );
};

/**
 * Individual message bubble
 */
interface MessageBubbleProps {
  message: ChatMessage;
}

const MessageBubble: React.FC<MessageBubbleProps> = ({ message }) => {
  return (
    <div className={`message ${message.role}`}>
      <div className="message-content">
        {message.content}

        {message.citations.length > 0 && (
          <div className="citations">
            {message.citations.map((citation) => (
              <span key={citation.id} className="citation" title={citation.text}>
                {citation.type === 'document' && citation.pageNumber
                  ? `[Page ${citation.pageNumber}]`
                  : citation.url
                  ? `[${citation.text}]`
                  : `[${citation.text}]`}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="message-time">
        {message.timestamp.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}
      </div>
    </div>
  );
};

/**
 * History Panel - shows list of threads
 */
interface HistoryPanelProps {
  threads: SearchThread[];
  documentTitle: string;
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onArchiveThread: (id: string) => void;
}

const HistoryPanel: React.FC<HistoryPanelProps> = ({
  threads,
  activeThreadId,
  onSelectThread,
  onArchiveThread,
}) => {
  if (threads.length === 0) {
    return (
      <div className="history-panel empty">
        <p>No chat history yet.</p>
        <p className="hint">Highlight text in the document to start a conversation.</p>
      </div>
    );
  }

  return (
    <div className="history-panel">
      <h3>Chat History</h3>
      <ul className="thread-list">
        {threads.map((thread) => (
          <li
            key={thread.id}
            className={`thread-item ${thread.id === activeThreadId ? 'active' : ''}`}
          >
            <button
              className="thread-button"
              onClick={() => onSelectThread(thread.id)}
            >
              <span className="thread-preview">"{thread.highlight.text.slice(0, 40)}..."</span>
              <span className="thread-meta">
                Page {thread.highlight.pageNumber} •{' '}
                {thread.createdAt.toLocaleDateString()}
              </span>
            </button>
            <button
              className="archive-button"
              onClick={(e) => {
                e.stopPropagation();
                onArchiveThread(thread.id);
              }}
              aria-label="Archive thread"
              title="Archive thread"
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * Empty state when no thread is selected
 */
const EmptyState: React.FC = () => {
  return (
    <div className="empty-state">
      <div className="empty-icon">📖</div>
      <h3>Welcome to Theodore</h3>
      <p>
        Highlight any text in the document and pause for a moment.
        I'll help you understand it better.
      </p>
      <div className="instructions">
        <div className="instruction">
          <span className="step">1</span>
          <span>Select text in the PDF</span>
        </div>
        <div className="instruction">
          <span className="step">2</span>
          <span>Keep your mouse still</span>
        </div>
        <div className="instruction">
          <span className="step">3</span>
          <span>Get instant context</span>
        </div>
      </div>
    </div>
  );
};
