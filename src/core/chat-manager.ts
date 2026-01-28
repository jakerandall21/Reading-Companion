/**
 * Chat Manager
 * Handles chat thread creation, message management, and thread operations
 */

import type {
  ChatMessage,
  Citation,
  HighlightEvent,
  SearchThread,
  ThreadStatus,
} from '../types';
import { v4 as uuidv4 } from 'uuid';

/**
 * Creates a new chat message
 */
export function createMessage(
  role: 'user' | 'assistant',
  content: string,
  citations: Citation[] = []
): ChatMessage {
  return {
    id: uuidv4(),
    role,
    content,
    citations,
    timestamp: new Date(),
  };
}

/**
 * Creates a new search thread from a highlight event
 */
export function createSearchThread(
  documentId: string,
  highlight: HighlightEvent,
  searchQuery: string
): SearchThread {
  return {
    id: uuidv4(),
    documentId,
    highlight,
    searchQuery,
    searchResults: [],
    messages: [],
    status: 'pending',
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

/**
 * Adds a message to a thread
 */
export function addMessageToThread(
  thread: SearchThread,
  message: ChatMessage
): SearchThread {
  return {
    ...thread,
    messages: [...thread.messages, message],
    updatedAt: new Date(),
  };
}

/**
 * Updates thread status
 */
export function updateThreadStatus(
  thread: SearchThread,
  status: ThreadStatus
): SearchThread {
  return {
    ...thread,
    status,
    updatedAt: new Date(),
  };
}

/**
 * Generates a thread label for display
 */
export function generateThreadLabel(thread: SearchThread, documentTitle: string): string {
  const timestamp = thread.createdAt.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const preview =
    thread.highlight.text.length > 30
      ? `${thread.highlight.text.slice(0, 30)}...`
      : thread.highlight.text;

  return `${documentTitle} • ${timestamp} • "${preview}"`;
}

/**
 * Constructs a search query from highlight context
 */
export function constructSearchQuery(highlight: HighlightEvent): string {
  // Use the highlighted text as the primary query
  // Could be enhanced with NLP for better query construction
  return highlight.text;
}

/**
 * Parses citations from assistant response
 */
export function parseCitations(content: string): {
  cleanContent: string;
  citations: Citation[];
} {
  const citations: Citation[] = [];
  const citationPattern = /\[(\d+)\]/g;
  let citationIndex = 0;

  // Extract citation references
  const matches = content.matchAll(citationPattern);
  for (const match of matches) {
    const id = `citation-${citationIndex++}`;
    citations.push({
      id,
      type: 'external',
      text: `Reference ${match[1]}`,
    });
  }

  return {
    cleanContent: content,
    citations,
  };
}

/**
 * Sorts threads by most recent activity
 */
export function sortThreadsByRecent(threads: SearchThread[]): SearchThread[] {
  return [...threads].sort(
    (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime()
  );
}

/**
 * Filters threads by document ID
 */
export function filterThreadsByDocument(
  threads: SearchThread[],
  documentId: string
): SearchThread[] {
  return threads.filter((thread) => thread.documentId === documentId);
}

/**
 * Filters threads by status
 */
export function filterThreadsByStatus(
  threads: SearchThread[],
  status: ThreadStatus
): SearchThread[] {
  return threads.filter((thread) => thread.status === status);
}

/**
 * Archives old threads (older than specified days)
 */
export function archiveOldThreads(
  threads: SearchThread[],
  daysOld: number = 30
): SearchThread[] {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - daysOld);

  return threads.map((thread) => {
    if (thread.status === 'active' && thread.updatedAt < cutoff) {
      return { ...thread, status: 'archived' as const };
    }
    return thread;
  });
}

/**
 * Exports thread to markdown format
 */
export function exportThreadToMarkdown(
  thread: SearchThread,
  documentTitle: string
): string {
  const lines: string[] = [
    `# Chat Thread: ${documentTitle}`,
    '',
    `**Created:** ${thread.createdAt.toISOString()}`,
    `**Highlighted Text:** "${thread.highlight.text}"`,
    `**Page:** ${thread.highlight.pageNumber}`,
    '',
    '---',
    '',
  ];

  for (const message of thread.messages) {
    const role = message.role === 'user' ? '**You:**' : '**Theodore:**';
    lines.push(role);
    lines.push('');
    lines.push(message.content);
    lines.push('');

    if (message.citations.length > 0) {
      lines.push('*Citations:*');
      for (const citation of message.citations) {
        if (citation.type === 'document' && citation.pageNumber) {
          lines.push(`- Page ${citation.pageNumber}: ${citation.text}`);
        } else if (citation.type === 'external' && citation.url) {
          lines.push(`- [${citation.text}](${citation.url})`);
        }
      }
      lines.push('');
    }
  }

  return lines.join('\n');
}

/**
 * Calculates thread statistics
 */
export function getThreadStats(threads: SearchThread[]): {
  total: number;
  active: number;
  pending: number;
  archived: number;
  totalMessages: number;
} {
  return {
    total: threads.length,
    active: threads.filter((t) => t.status === 'active').length,
    pending: threads.filter((t) => t.status === 'pending').length,
    archived: threads.filter((t) => t.status === 'archived').length,
    totalMessages: threads.reduce((sum, t) => sum + t.messages.length, 0),
  };
}
