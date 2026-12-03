// @vitest-environment jsdom
import '../../test/dom-setup';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AutomationCanvasBuilderPage from '@/app/automations/[id]/page';

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'wf-1' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));

const canvasNodes = [
  { id: 'n1', type: 'TRIGGER', title: 'Drag me', x: 100, y: 100, config: {} },
];

globalThis.fetch = vi.fn(async (url: string) => {
  const body = String(url).includes('/api/automations/')
    ? { success: true, data: { name: 'Test', status: 'DRAFT', triggerConfig: { canvasNodes, canvasEdges: [] }, steps: [] } }
    : { success: true, data: [] };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
}) as unknown as typeof fetch;

describe('automation builder node drag', () => {
  it('survives a fast drag where mouseup lands before React applies the last move', async () => {
    const errors: unknown[] = [];
    const onError = (e: ErrorEvent) => errors.push(e.error);
    window.addEventListener('error', onError);

    render(<AutomationCanvasBuilderPage />);
    const node = await screen.findByText('Drag me');

    fireEvent.mouseDown(node, { button: 0, clientX: 10, clientY: 10 });

    // A quick flick: the final mousemove and the mouseup are handled in the same
    // React batch, so the queued node update runs after mouseup cleared the drag.
    let thrown: unknown = null;
    try {
      act(() => {
        for (let i = 1; i <= 20; i++) {
          window.dispatchEvent(new MouseEvent('mousemove', { clientX: 10 + i * 40, clientY: 10 + i * 25 }));
        }
        window.dispatchEvent(new MouseEvent('mouseup', { clientX: 810, clientY: 510 }));
      });
    } catch (e) {
      thrown = e;
    }
    window.removeEventListener('error', onError);

    expect(thrown).toBeNull();
    expect(errors).toEqual([]);
    // The node ended at the last pointer position (start 100 + 800 / 500 delta).
    const moved = screen.getByText('Drag me').closest('[style*="translate"]') as HTMLElement;
    expect(moved.style.transform).toBe('translate(900px, 600px)');
  });
});
