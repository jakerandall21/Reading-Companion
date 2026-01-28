/**
 * Search Orchestrator
 * Coordinates the search flow from highlight to response
 */

import type {
  Document,
  HighlightEvent,
  SearchThread,
  StreamChunk,
} from '../types';
import {
  createSearchThread,
  addMessageToThread,
  updateThreadStatus,
  createMessage,
  constructSearchQuery,
} from './chat-manager';
import {
  performSearch,
  askFollowUp,
  performWebSearch,
  extractCitations,
} from '../services/anthropic-client';

export interface SearchOrchestrator {
  initiateSearch: (
    document: Document,
    highlight: HighlightEvent,
    onUpdate: (thread: SearchThread) => void,
    onStream: (chunk: StreamChunk) => void,
    abortSignal?: AbortSignal
  ) => Promise<SearchThread>;

  continueConversation: (
    thread: SearchThread,
    document: Document,
    question: string,
    onUpdate: (thread: SearchThread) => void,
    onStream: (chunk: StreamChunk) => void,
    abortSignal?: AbortSignal
  ) => Promise<SearchThread>;
}

/**
 * Creates the search orchestrator
 */
export function createSearchOrchestrator(): SearchOrchestrator {
  return {
    initiateSearch,
    continueConversation,
  };
}

/**
 * Initiates a new search from a highlight event
 */
async function initiateSearch(
  document: Document,
  highlight: HighlightEvent,
  onUpdate: (thread: SearchThread) => void,
  onStream: (chunk: StreamChunk) => void,
  abortSignal?: AbortSignal
): Promise<SearchThread> {
  // Construct search query
  const searchQuery = constructSearchQuery(highlight);

  // Create new thread
  let thread = createSearchThread(document.id, highlight, searchQuery);
  onUpdate(thread);

  // Perform web search for additional context
  const searchResults = await performWebSearch(searchQuery, abortSignal);
  thread = { ...thread, searchResults };
  onUpdate(thread);

  // Update thread status to active
  thread = updateThreadStatus(thread, 'active');
  onUpdate(thread);

  // Stream response from Claude
  let responseContent = '';

  try {
    const responseStream = await performSearch(
      {
        highlightedText: highlight.text,
        surroundingContext: highlight.surroundingContext,
        documentTitle: document.title,
        pageNumber: highlight.pageNumber,
      },
      searchResults,
      abortSignal
    );

    for await (const chunk of responseStream) {
      if (abortSignal?.aborted) break;

      onStream(chunk);

      if (chunk.type === 'text' && chunk.content) {
        responseContent += chunk.content;
      } else if (chunk.type === 'error') {
        throw new Error(chunk.error);
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name !== 'AbortError') {
      onStream({
        type: 'error',
        error: error.message,
      });
    }
    throw error;
  }

  // Extract citations and create message
  const citations = extractCitations(responseContent);
  const assistantMessage = createMessage('assistant', responseContent, citations);

  // Add message to thread
  thread = addMessageToThread(thread, assistantMessage);
  onUpdate(thread);

  return thread;
}

/**
 * Continues a conversation with a follow-up question
 */
async function continueConversation(
  thread: SearchThread,
  document: Document,
  question: string,
  onUpdate: (thread: SearchThread) => void,
  onStream: (chunk: StreamChunk) => void,
  abortSignal?: AbortSignal
): Promise<SearchThread> {
  // Add user question to thread
  const userMessage = createMessage('user', question);
  let updatedThread = addMessageToThread(thread, userMessage);
  onUpdate(updatedThread);

  // Build conversation history
  const conversationHistory = updatedThread.messages.map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  // Stream response from Claude
  let responseContent = '';

  try {
    const responseStream = await askFollowUp(
      question,
      document.title,
      thread.highlight.pageNumber,
      thread.highlight.text,
      thread.highlight.surroundingContext,
      thread.searchResults,
      conversationHistory.slice(0, -1), // Exclude the question we just added
      abortSignal
    );

    for await (const chunk of responseStream) {
      if (abortSignal?.aborted) break;

      onStream(chunk);

      if (chunk.type === 'text' && chunk.content) {
        responseContent += chunk.content;
      } else if (chunk.type === 'error') {
        throw new Error(chunk.error);
      }
    }
  } catch (error) {
    if (error instanceof Error && error.name !== 'AbortError') {
      onStream({
        type: 'error',
        error: error.message,
      });
    }
    throw error;
  }

  // Extract citations and create message
  const citations = extractCitations(responseContent);
  const assistantMessage = createMessage('assistant', responseContent, citations);

  // Add message to thread
  updatedThread = addMessageToThread(updatedThread, assistantMessage);
  onUpdate(updatedThread);

  return updatedThread;
}

/**
 * Utility to find related passages in the document
 */
export function findRelatedPassages(
  document: Document,
  query: string,
  maxResults: number = 5
): Array<{ pageNumber: number; text: string; relevance: number }> {
  const results: Array<{ pageNumber: number; text: string; relevance: number }> = [];
  const queryTerms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 2);

  for (let i = 0; i < document.textContent.length; i++) {
    const pageText = document.textContent[i];
    const sentences = pageText.split(/[.!?]+/).filter((s) => s.trim().length > 0);

    for (const sentence of sentences) {
      const sentenceLower = sentence.toLowerCase();
      const matchCount = queryTerms.filter((term) =>
        sentenceLower.includes(term)
      ).length;

      if (matchCount > 0) {
        const relevance = matchCount / queryTerms.length;

        results.push({
          pageNumber: i + 1,
          text: sentence.trim(),
          relevance,
        });
      }
    }
  }

  // Sort by relevance and return top results
  return results
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, maxResults);
}
