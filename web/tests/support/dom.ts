import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, vi } from 'vitest';

export function createTestPage() {
  let host: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  function find<T extends Element = HTMLElement>(selector: string): T {
    const node = host.querySelector<T>(selector);
    if (!node) throw new Error('Elemento ausente: ' + selector);
    return node;
  }
  return {
    render: async (node: ReactNode) => act(async () => root.render(node)),
    find,
    content: () => host.textContent,
    click: async (label: string) => {
      const button = [...host.querySelectorAll('button')].find(
        (el) => el.textContent === label,
      );
      if (!button) throw new Error('Botón ausente: ' + label);
      await act(async () => button.click());
    },
    submit: async () =>
      act(async () => {
        find('form').dispatchEvent(
          new Event('submit', { bubbles: true, cancelable: true }),
        );
      }),
  };
}
