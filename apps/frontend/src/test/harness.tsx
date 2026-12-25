import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';
import { type AuthMode, AuthProvider, configureAuth } from '../auth/auth-context';
import editorEn from '../i18n/locales/en/editor.json';
import editorFr from '../i18n/locales/fr/editor.json';
import { routeTree } from '../router';

export interface ApiHandler {
  method?: string;
  /** Sous-chaîne ou regex testée contre l'URL. */
  path: string | RegExp;
  status?: number;
  body?: unknown;
}

/**
 * Mocke `fetch` (utilisé par le mutator Orval) à partir d'une table de handlers.
 * Renvoie le premier handler dont méthode + chemin correspondent.
 */
export function mockApi(handlers: ApiHandler[]): ReturnType<typeof vi.fn> {
  const fn = vi.fn(async (url: string, opts?: RequestInit) => {
    const method = (opts?.method ?? 'GET').toUpperCase();
    const handler = handlers.find(
      (h) =>
        (h.method ?? 'GET').toUpperCase() === method &&
        // A string names the end of the path (`/quizzes` is the list, not a quiz of it).
        (typeof h.path === 'string' ? url.split('?')[0].endsWith(h.path) : h.path.test(url)),
    );
    const status = handler?.status ?? (handler ? 200 : 404);
    const body = handler?.body === undefined ? '' : JSON.stringify(handler.body);
    return new Response(body, {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

/**
 * Rend l'application complète sur une route donnée (router en mémoire). `mode` et
 * `oidcAuthed` arment l'état hors-React lu par les gardes (comme `main.tsx` au
 * démarrage) : sous `oidc`, une page gardée exige `oidcAuthed`.
 */
export function renderApp(initialPath: string, mode: AuthMode = 'none', oidcAuthed = false) {
  configureAuth(mode, oidcAuthed);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider mode={mode}>
        <RouterProvider router={router as never} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { router, queryClient, ...utils };
}

/**
 * Types Markdown into a `MarkdownEditor` field found by its accessible label:
 * switches that field to source mode (the WYSIWYG contenteditable has no value
 * setter in jsdom), then changes the textarea.
 */
export function setMarkdownField(label: string, value: string) {
  const field = screen.getByLabelText(label);
  const toggle = within(field.closest('[data-markdown-editor]') as HTMLElement).getByRole(
    'button',
    { name: 'Markdown' },
  );
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

/** A type's name on the French screens: English until it is translated. */
const nameOf = (type: keyof typeof editorEn.questionType) =>
  (editorFr.questionType as Partial<typeof editorEn.questionType>)[type] ??
  editorEn.questionType[type];

/**
 * Changes the open question's type as its form does: "Changer…", the type's card in
 * the step modal, then "Appliquer".
 */
export function changeType(type: keyof typeof editorEn.questionType) {
  fireEvent.click(screen.getByRole('button', { name: editorFr.stepModal.change }));
  const modal = within(screen.getByRole('dialog', { name: editorFr.stepModal.changeTitle }));
  fireEvent.click(modal.getByRole('button', { name: nameOf(type) }));
  fireEvent.click(modal.getByRole('button', { name: editorFr.timeline.layoutApply }));
}
