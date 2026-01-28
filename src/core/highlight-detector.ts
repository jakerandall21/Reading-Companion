/**
 * Highlight Detection System
 * Detects text selection and triggers search after mouse stillness
 * Uses requestAnimationFrame for performance-optimal stillness detection
 */

import type { HighlightEvent, StillnessConfig } from '../types';

export interface HighlightDetectorOptions {
  container: HTMLElement;
  config: StillnessConfig;
  onHighlight: (event: HighlightEvent) => void;
  onPending: () => void;
  onCancel: () => void;
}

interface SelectionState {
  text: string;
  range: Range | null;
  pageNumber: number;
  characterOffset: number;
}

/**
 * Creates a highlight detector that monitors text selection and mouse stillness
 * within the specified container element.
 */
export function createHighlightDetector(options: HighlightDetectorOptions): () => void {
  const { container, config, onHighlight, onPending, onCancel } = options;

  let stillnessTimer: number | null = null;
  let rafId: number | null = null;
  let lastMousePosition = { x: 0, y: 0 };
  let stillnessStartTime: number | null = null;
  let currentSelection: SelectionState | null = null;
  let isPending = false;

  /**
   * Extracts surrounding context from the selection (±500 chars)
   */
  function getSurroundingContext(range: Range): string {
    const container = range.commonAncestorContainer;
    const textContent = container.textContent || '';
    const selectionText = range.toString();
    const selectionIndex = textContent.indexOf(selectionText);

    if (selectionIndex === -1) {
      return textContent.slice(0, 1000);
    }

    const contextStart = Math.max(0, selectionIndex - 500);
    const contextEnd = Math.min(textContent.length, selectionIndex + selectionText.length + 500);

    return textContent.slice(contextStart, contextEnd);
  }

  /**
   * Determines the page number from the selection's position in the DOM
   */
  function getPageNumber(range: Range): number {
    let element: Node | null = range.commonAncestorContainer;

    while (element && element !== container) {
      if (element instanceof HTMLElement) {
        const pageAttr = element.getAttribute('data-page-number');
        if (pageAttr) {
          return parseInt(pageAttr, 10);
        }
      }
      element = element.parentNode;
    }

    return 1; // Default to page 1 if not found
  }

  /**
   * Gets the character offset within the page
   */
  function getCharacterOffset(range: Range): number {
    const preRange = document.createRange();
    const pageElement = range.startContainer.parentElement?.closest('[data-page-number]');

    if (pageElement) {
      preRange.setStart(pageElement, 0);
      preRange.setEnd(range.startContainer, range.startOffset);
      return preRange.toString().length;
    }

    return range.startOffset;
  }

  /**
   * Captures the current text selection state
   */
  function captureSelection(): SelectionState | null {
    const selection = window.getSelection();

    if (!selection || selection.isCollapsed || !selection.rangeCount) {
      return null;
    }

    const range = selection.getRangeAt(0);
    const text = selection.toString().trim();

    // Check minimum selection length
    if (text.length < config.minSelectionLength) {
      return null;
    }

    // Verify selection is within our container
    if (!container.contains(range.commonAncestorContainer)) {
      return null;
    }

    return {
      text,
      range: range.cloneRange(),
      pageNumber: getPageNumber(range),
      characterOffset: getCharacterOffset(range),
    };
  }

  /**
   * Stillness detection using requestAnimationFrame
   */
  function checkStillness(timestamp: number): void {
    if (!stillnessStartTime) {
      stillnessStartTime = timestamp;
    }

    const elapsed = timestamp - stillnessStartTime;

    if (elapsed >= config.threshold) {
      // Stillness threshold reached - trigger highlight
      triggerHighlight();
      return;
    }

    // Continue checking
    rafId = requestAnimationFrame(checkStillness);
  }

  /**
   * Triggers the highlight event with captured selection data
   */
  function triggerHighlight(): void {
    if (!currentSelection || !currentSelection.range) {
      cancelPending();
      return;
    }

    const highlightEvent: HighlightEvent = {
      text: currentSelection.text,
      pageNumber: currentSelection.pageNumber,
      boundingRect: currentSelection.range.getBoundingClientRect(),
      surroundingContext: getSurroundingContext(currentSelection.range),
      timestamp: Date.now(),
      characterOffset: currentSelection.characterOffset,
    };

    cleanup();
    onHighlight(highlightEvent);
  }

  /**
   * Cancels pending stillness detection
   */
  function cancelPending(): void {
    if (isPending) {
      isPending = false;
      onCancel();
    }

    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }

    if (stillnessTimer !== null) {
      clearTimeout(stillnessTimer);
      stillnessTimer = null;
    }

    stillnessStartTime = null;
  }

  /**
   * Starts stillness detection
   */
  function startStillnessDetection(): void {
    if (!config.enabled) return;

    currentSelection = captureSelection();

    if (!currentSelection) {
      return;
    }

    isPending = true;
    onPending();
    stillnessStartTime = null;
    rafId = requestAnimationFrame(checkStillness);
  }

  /**
   * Handles mouse movement - resets stillness timer
   */
  function handleMouseMove(event: MouseEvent): void {
    const dx = Math.abs(event.clientX - lastMousePosition.x);
    const dy = Math.abs(event.clientY - lastMousePosition.y);

    // Only reset if mouse actually moved (threshold of 2px to account for jitter)
    if (dx > 2 || dy > 2) {
      lastMousePosition = { x: event.clientX, y: event.clientY };
      cancelPending();
    }
  }

  /**
   * Handles mouse up - captures selection and starts stillness detection
   */
  function handleMouseUp(event: MouseEvent): void {
    lastMousePosition = { x: event.clientX, y: event.clientY };

    // Small delay to ensure selection is complete
    stillnessTimer = window.setTimeout(() => {
      startStillnessDetection();
    }, 50);
  }

  /**
   * Handles keyboard events - Escape cancels pending search
   */
  function handleKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && isPending) {
      cancelPending();
      window.getSelection()?.removeAllRanges();
    }
  }

  /**
   * Cleanup function
   */
  function cleanup(): void {
    cancelPending();
    currentSelection = null;
  }

  // Attach event listeners
  container.addEventListener('mouseup', handleMouseUp);
  container.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('keydown', handleKeyDown);

  // Return cleanup function
  return () => {
    cleanup();
    container.removeEventListener('mouseup', handleMouseUp);
    container.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('keydown', handleKeyDown);
  };
}

/**
 * Default stillness configuration
 */
export const defaultStillnessConfig: StillnessConfig = {
  threshold: 800, // 800ms stillness required
  minSelectionLength: 2, // Minimum 2 characters
  enabled: true,
};
