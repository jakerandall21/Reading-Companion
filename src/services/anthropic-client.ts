/**
 * Anthropic Claude API Client
 * Handles communication with Claude for search and Q&A
 */

import Anthropic from '@anthropic-ai/sdk';
import type { Citation, SearchRequest, SearchResult, StreamChunk } from '../types';

const MODEL = 'claude-sonnet-4-20250514';
const MAX_TOKENS = 4096;
const TEMPERATURE = 0.3;

/**
 * Creates the Anthropic client instance
 */
function createClient(): Anthropic {
  const apiKey = import.meta.env.VITE_ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error(
      'VITE_ANTHROPIC_API_KEY environment variable is required. ' +
      'Please set it in your .env file.'
    );
  }

  return new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true, // Required for browser usage
  });
}

let clientInstance: Anthropic | null = null;

function getClient(): Anthropic {
  if (!clientInstance) {
    clientInstance = createClient();
  }
  return clientInstance;
}

/**
 * Generates the system prompt for Theodore
 */
function generateSystemPrompt(
  documentTitle: string,
  pageNumber: number,
  highlightedText: string,
  surroundingContext: string,
  searchResults: SearchResult[]
): string {
  const searchResultsText = searchResults.length > 0
    ? searchResults
        .map((r, i) => `[${i + 1}] ${r.title}\nSource: ${r.url}\n${r.snippet}`)
        .join('\n\n')
    : 'No external search results available.';

  return `You are Theodore, an intelligent reading assistant. The user has highlighted text in a PDF document and seeks deeper understanding.

CONTEXT:
- Document: ${documentTitle}
- Page: ${pageNumber}
- Highlighted text: "${highlightedText}"
- Surrounding context: "${surroundingContext}"
- Search results:
${searchResultsText}

GUIDELINES:
1. Ground responses in the document first, then external sources
2. Cite specific page numbers for document references using [Page X] format
3. Cite URLs for external sources using [Source N] format
4. Use conversational prose, not bullet lists unless specifically helpful
5. Acknowledge uncertainty when appropriate
6. Invite follow-up questions naturally
7. Be concise but thorough - aim for clarity over length
8. If the highlighted text is a term or concept, explain it in context of the document`;
}

/**
 * Performs initial search and generates response for highlighted text
 */
export async function performSearch(
  request: SearchRequest,
  searchResults: SearchResult[],
  abortSignal?: AbortSignal
): Promise<AsyncIterable<StreamChunk>> {
  const client = getClient();

  const systemPrompt = generateSystemPrompt(
    request.documentTitle,
    request.pageNumber,
    request.highlightedText,
    request.surroundingContext,
    searchResults
  );

  const userMessage = `Please explain "${request.highlightedText}" in the context of this document. What does it mean, and why is it significant here?`;

  return streamResponse(client, systemPrompt, userMessage, abortSignal);
}

/**
 * Handles follow-up questions in a chat thread
 */
export async function askFollowUp(
  question: string,
  documentTitle: string,
  pageNumber: number,
  highlightedText: string,
  surroundingContext: string,
  searchResults: SearchResult[],
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
  abortSignal?: AbortSignal
): Promise<AsyncIterable<StreamChunk>> {
  const client = getClient();

  const systemPrompt = generateSystemPrompt(
    documentTitle,
    pageNumber,
    highlightedText,
    surroundingContext,
    searchResults
  );

  // Build messages array with conversation history
  const messages: Anthropic.MessageParam[] = conversationHistory.map((msg) => ({
    role: msg.role,
    content: msg.content,
  }));

  // Add the new question
  messages.push({
    role: 'user',
    content: question,
  });

  return streamResponseWithHistory(client, systemPrompt, messages, abortSignal);
}

/**
 * Streams response from Claude API
 */
async function* streamResponse(
  client: Anthropic,
  systemPrompt: string,
  userMessage: string,
  abortSignal?: AbortSignal
): AsyncIterable<StreamChunk> {
  try {
    const stream = await client.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      temperature: TEMPERATURE,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMessage }],
    });

    for await (const event of stream) {
      if (abortSignal?.aborted) {
        yield { type: 'done' };
        return;
      }

      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { type: 'text', content: event.delta.text };
      }
    }

    yield { type: 'done' };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      yield { type: 'done' };
    } else {
      yield {
        type: 'error',
        error: error instanceof Error ? error.message : 'Unknown error occurred',
      };
    }
  }
}

/**
 * Streams response with conversation history
 */
async function* streamResponseWithHistory(
  client: Anthropic,
  systemPrompt: string,
  messages: Anthropic.MessageParam[],
  abortSignal?: AbortSignal
): AsyncIterable<StreamChunk> {
  try {
    const stream = await client.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      temperature: TEMPERATURE,
      system: systemPrompt,
      messages,
    });

    for await (const event of stream) {
      if (abortSignal?.aborted) {
        yield { type: 'done' };
        return;
      }

      if (
        event.type === 'content_block_delta' &&
        event.delta.type === 'text_delta'
      ) {
        yield { type: 'text', content: event.delta.text };
      }
    }

    yield { type: 'done' };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      yield { type: 'done' };
    } else {
      yield {
        type: 'error',
        error: error instanceof Error ? error.message : 'Unknown error occurred',
      };
    }
  }
}

/**
 * Extracts citations from response text
 */
export function extractCitations(text: string): Citation[] {
  const citations: Citation[] = [];

  // Match [Page X] format
  const pagePattern = /\[Page\s+(\d+)\]/gi;
  let match;

  while ((match = pagePattern.exec(text)) !== null) {
    citations.push({
      id: `page-${match[1]}`,
      type: 'document',
      pageNumber: parseInt(match[1], 10),
      text: `Page ${match[1]}`,
    });
  }

  // Match [Source N] or numbered references
  const sourcePattern = /\[(?:Source\s+)?(\d+)\]/gi;

  while ((match = sourcePattern.exec(text)) !== null) {
    // Skip if this is actually a page reference
    if (!text.slice(match.index - 5, match.index).includes('Page')) {
      citations.push({
        id: `source-${match[1]}`,
        type: 'external',
        text: `Source ${match[1]}`,
      });
    }
  }

  return citations;
}

/**
 * Performs web search using Claude's web search capability
 * Falls back to a simple response if web search is unavailable
 */
export async function performWebSearch(
  query: string,
  _abortSignal?: AbortSignal
): Promise<SearchResult[]> {
  // In a production environment, this would use a real search API
  // For now, we return empty results and rely on Claude's knowledge
  console.log('Web search query:', query);

  // Placeholder for actual search integration
  // Could integrate with:
  // - Semantic Scholar API for academic papers
  // - DuckDuckGo Instant Answer API
  // - Custom search endpoint

  return [];
}
