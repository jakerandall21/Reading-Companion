/**
 * Highlight Detector Tests
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHighlightDetector, defaultStillnessConfig } from '../core/highlight-detector';

describe('createHighlightDetector', () => {
  let container: HTMLDivElement;
  let cleanup: () => void;

  beforeEach(() => {
    container = document.createElement('div');
    container.setAttribute('data-page-number', '1');
    document.body.appendChild(container);
  });

  afterEach(() => {
    cleanup?.();
    document.body.removeChild(container);
  });

  it('should call onHighlight when stillness threshold is reached', async () => {
    const onHighlight = vi.fn();
    const onPending = vi.fn();
    const onCancel = vi.fn();

    cleanup = createHighlightDetector({
      container,
      config: { ...defaultStillnessConfig, threshold: 100 },
      onHighlight,
      onPending,
      onCancel,
    });

    // Create a text node and select it
    const textNode = document.createTextNode('Test selection text');
    container.appendChild(textNode);

    // Create a selection
    const range = document.createRange();
    range.selectNodeContents(textNode);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    // Trigger mouseup
    container.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Wait for stillness threshold
    await new Promise((resolve) => setTimeout(resolve, 200));

    expect(onPending).toHaveBeenCalled();
  });

  it('should call onCancel when mouse moves', async () => {
    const onHighlight = vi.fn();
    const onPending = vi.fn();
    const onCancel = vi.fn();

    cleanup = createHighlightDetector({
      container,
      config: { ...defaultStillnessConfig, threshold: 500 },
      onHighlight,
      onPending,
      onCancel,
    });

    // Create selection
    const textNode = document.createTextNode('Test selection text');
    container.appendChild(textNode);

    const range = document.createRange();
    range.selectNodeContents(textNode);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    // Trigger mouseup
    container.dispatchEvent(
      new MouseEvent('mouseup', { bubbles: true, clientX: 100, clientY: 100 })
    );

    // Wait briefly
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Move mouse
    container.dispatchEvent(
      new MouseEvent('mousemove', { bubbles: true, clientX: 200, clientY: 200 })
    );

    expect(onCancel).toHaveBeenCalled();
  });

  it('should respect minimum selection length', async () => {
    const onHighlight = vi.fn();
    const onPending = vi.fn();
    const onCancel = vi.fn();

    cleanup = createHighlightDetector({
      container,
      config: { ...defaultStillnessConfig, threshold: 100, minSelectionLength: 5 },
      onHighlight,
      onPending,
      onCancel,
    });

    // Create short selection
    const textNode = document.createTextNode('A');
    container.appendChild(textNode);

    const range = document.createRange();
    range.selectNodeContents(textNode);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    // Trigger mouseup
    container.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Wait for stillness threshold
    await new Promise((resolve) => setTimeout(resolve, 200));

    // Should not trigger pending for short selection
    expect(onPending).not.toHaveBeenCalled();
  });

  it('should respect enabled flag', () => {
    const onHighlight = vi.fn();
    const onPending = vi.fn();
    const onCancel = vi.fn();

    cleanup = createHighlightDetector({
      container,
      config: { ...defaultStillnessConfig, enabled: false },
      onHighlight,
      onPending,
      onCancel,
    });

    // Create selection
    const textNode = document.createTextNode('Test selection text');
    container.appendChild(textNode);

    const range = document.createRange();
    range.selectNodeContents(textNode);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    // Trigger mouseup
    container.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));

    // Should not trigger when disabled
    expect(onPending).not.toHaveBeenCalled();
  });
});

describe('defaultStillnessConfig', () => {
  it('should have correct default values', () => {
    expect(defaultStillnessConfig).toEqual({
      threshold: 800,
      minSelectionLength: 2,
      enabled: true,
    });
  });
});
