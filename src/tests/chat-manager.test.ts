/**
 * Chat Manager Tests
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { v4 as uuidv4 } from 'uuid';
import {
  createMessage,
  createSearchThread,
  addMessageToThread,
  updateThreadStatus,
  generateThreadLabel,
  constructSearchQuery,
  sortThreadsByRecent,
  filterThreadsByDocument,
  filterThreadsByStatus,
  exportThreadToMarkdown,
  getThreadStats,
} from '../core/chat-manager';
import type { HighlightEvent, SearchThread } from '../types';

describe('createMessage', () => {
  it('should create a user message', () => {
    const message = createMessage('user', 'Hello');

    expect(message.role).toBe('user');
    expect(message.content).toBe('Hello');
    expect(message.citations).toEqual([]);
    expect(message.id).toBeDefined();
    expect(message.timestamp).toBeInstanceOf(Date);
  });

  it('should create an assistant message with citations', () => {
    const citations = [
      { id: '1', type: 'document' as const, pageNumber: 5, text: 'Reference' },
    ];
    const message = createMessage('assistant', 'Response', citations);

    expect(message.role).toBe('assistant');
    expect(message.citations).toEqual(citations);
  });
});

describe('createSearchThread', () => {
  const mockHighlight: HighlightEvent = {
    text: 'Test highlight',
    pageNumber: 1,
    boundingRect: new DOMRect(0, 0, 100, 20),
    surroundingContext: 'Context around test highlight text',
    timestamp: Date.now(),
    characterOffset: 0,
  };

  it('should create a search thread', () => {
    const thread = createSearchThread('doc-123', mockHighlight, 'test query');

    expect(thread.documentId).toBe('doc-123');
    expect(thread.highlight).toEqual(mockHighlight);
    expect(thread.searchQuery).toBe('test query');
    expect(thread.status).toBe('pending');
    expect(thread.messages).toEqual([]);
    expect(thread.searchResults).toEqual([]);
    expect(thread.id).toBeDefined();
  });
});

describe('addMessageToThread', () => {
  let thread: SearchThread;

  beforeEach(() => {
    const mockHighlight: HighlightEvent = {
      text: 'Test',
      pageNumber: 1,
      boundingRect: new DOMRect(),
      surroundingContext: 'Context',
      timestamp: Date.now(),
      characterOffset: 0,
    };
    thread = createSearchThread('doc-123', mockHighlight, 'query');
  });

  it('should add a message to the thread', () => {
    const message = createMessage('user', 'Question');
    const updated = addMessageToThread(thread, message);

    expect(updated.messages).toHaveLength(1);
    expect(updated.messages[0]).toEqual(message);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(thread.updatedAt.getTime());
  });

  it('should preserve existing messages', () => {
    const message1 = createMessage('user', 'First');
    const message2 = createMessage('assistant', 'Second');

    let updated = addMessageToThread(thread, message1);
    updated = addMessageToThread(updated, message2);

    expect(updated.messages).toHaveLength(2);
  });
});

describe('updateThreadStatus', () => {
  it('should update thread status', () => {
    const mockHighlight: HighlightEvent = {
      text: 'Test',
      pageNumber: 1,
      boundingRect: new DOMRect(),
      surroundingContext: 'Context',
      timestamp: Date.now(),
      characterOffset: 0,
    };
    const thread = createSearchThread('doc-123', mockHighlight, 'query');
    const updated = updateThreadStatus(thread, 'active');

    expect(updated.status).toBe('active');
    expect(thread.status).toBe('pending'); // Original unchanged
  });
});

describe('generateThreadLabel', () => {
  it('should generate a label with document title and preview', () => {
    const mockHighlight: HighlightEvent = {
      text: 'A very long highlighted text that should be truncated',
      pageNumber: 1,
      boundingRect: new DOMRect(),
      surroundingContext: 'Context',
      timestamp: Date.now(),
      characterOffset: 0,
    };
    const thread = createSearchThread('doc-123', mockHighlight, 'query');
    const label = generateThreadLabel(thread, 'My Document');

    expect(label).toContain('My Document');
    expect(label).toContain('...');
  });
});

describe('constructSearchQuery', () => {
  it('should return the highlighted text', () => {
    const mockHighlight: HighlightEvent = {
      text: 'machine learning',
      pageNumber: 1,
      boundingRect: new DOMRect(),
      surroundingContext: 'Context about machine learning algorithms',
      timestamp: Date.now(),
      characterOffset: 0,
    };

    const query = constructSearchQuery(mockHighlight);
    expect(query).toBe('machine learning');
  });
});

describe('thread filtering and sorting', () => {
  let threads: SearchThread[];

  beforeEach(() => {
    const createThread = (
      id: string,
      docId: string,
      status: 'pending' | 'active' | 'archived',
      date: Date
    ): SearchThread => ({
      id,
      documentId: docId,
      highlight: {
        text: 'Test',
        pageNumber: 1,
        boundingRect: new DOMRect(),
        surroundingContext: 'Context',
        timestamp: Date.now(),
        characterOffset: 0,
      },
      searchQuery: 'query',
      searchResults: [],
      messages: [],
      status,
      createdAt: date,
      updatedAt: date,
    });

    threads = [
      createThread('1', 'doc-a', 'active', new Date('2024-01-01')),
      createThread('2', 'doc-a', 'archived', new Date('2024-01-02')),
      createThread('3', 'doc-b', 'active', new Date('2024-01-03')),
      createThread('4', 'doc-b', 'pending', new Date('2024-01-04')),
    ];
  });

  it('should sort threads by most recent', () => {
    const sorted = sortThreadsByRecent(threads);

    expect(sorted[0].id).toBe('4');
    expect(sorted[3].id).toBe('1');
  });

  it('should filter threads by document', () => {
    const filtered = filterThreadsByDocument(threads, 'doc-a');

    expect(filtered).toHaveLength(2);
    expect(filtered.every((t) => t.documentId === 'doc-a')).toBe(true);
  });

  it('should filter threads by status', () => {
    const filtered = filterThreadsByStatus(threads, 'active');

    expect(filtered).toHaveLength(2);
    expect(filtered.every((t) => t.status === 'active')).toBe(true);
  });
});

describe('exportThreadToMarkdown', () => {
  it('should export thread as markdown', () => {
    const mockHighlight: HighlightEvent = {
      text: 'Test highlight',
      pageNumber: 5,
      boundingRect: new DOMRect(),
      surroundingContext: 'Context',
      timestamp: Date.now(),
      characterOffset: 0,
    };
    let thread = createSearchThread('doc-123', mockHighlight, 'query');
    thread = addMessageToThread(thread, createMessage('user', 'Question?'));
    thread = addMessageToThread(thread, createMessage('assistant', 'Answer.'));

    const markdown = exportThreadToMarkdown(thread, 'Test Document');

    expect(markdown).toContain('# Chat Thread: Test Document');
    expect(markdown).toContain('Test highlight');
    expect(markdown).toContain('**Page:** 5');
    expect(markdown).toContain('**You:**');
    expect(markdown).toContain('**Theodore:**');
  });
});

describe('getThreadStats', () => {
  it('should calculate thread statistics', () => {
    const createThread = (
      status: 'pending' | 'active' | 'archived',
      messageCount: number
    ): SearchThread => ({
      id: uuidv4(),
      documentId: 'doc',
      highlight: {
        text: 'Test',
        pageNumber: 1,
        boundingRect: new DOMRect(),
        surroundingContext: 'Context',
        timestamp: Date.now(),
        characterOffset: 0,
      },
      searchQuery: 'query',
      searchResults: [],
      messages: Array(messageCount)
        .fill(null)
        .map(() => createMessage('user', 'msg')),
      status,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const threads = [
      createThread('active', 2),
      createThread('active', 3),
      createThread('pending', 1),
      createThread('archived', 4),
    ];

    const stats = getThreadStats(threads);

    expect(stats.total).toBe(4);
    expect(stats.active).toBe(2);
    expect(stats.pending).toBe(1);
    expect(stats.archived).toBe(1);
    expect(stats.totalMessages).toBe(10);
  });
});
