import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NO_SETTINGS_ANSWER, type SettingsFormState } from '@/app/(signed-in)/administration/limits/form-state';
import { SettingsForm } from '@/components/SettingsForm';
import type { SettingItem } from '@/setting-values';

type Action = (previous: SettingsFormState, form: FormData) => Promise<SettingsFormState>;

const item = (name: string, value: number, version = 0): SettingItem => ({ name, value, defaultValue: 50, version });
const FIELDS = (['pages', 'questions'] as const).map((name) => ({ name, label: name, unit: 'u', hint: `default of ${name}` }));
const form = (action: Action, items: readonly SettingItem[] = [item('pages', 500), item('questions', 50)]) => (
  <SettingsForm labelledBy="x" fields={FIELDS} items={items} language="pt-BR" save="Salvar" action={action} />
);
const answered = (previous: SettingsFormState, fields: Partial<SettingsFormState>): SettingsFormState => ({ ...NO_SETTINGS_ANSWER, ...fields, serial: previous.serial + 1 });
const field = (name: string) => screen.getByRole('textbox', { name }) as HTMLInputElement;
const sent = (action: ReturnType<typeof vi.fn<Action>>, call: number) => Object.fromEntries(action.mock.calls[call]![1].entries());

async function type(name: string, text: string) {
  await userEvent.clear(field(name));
  await userEvent.type(field(name), text);
}
/** Saves and waits for the answer: the fields are read-only until it is in, which on a busy machine is after the click. */
async function save() {
  await userEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(screen.getAllByRole('textbox').every((box) => !(box as HTMLInputElement).readOnly)).toBe(true));
}

afterEach(() => cleanup());

describe('a card of "Limites" (Story 9.9)', () => {
  it('sends only what was changed, over the version it was read at, and shows what was saved', async () => {
    const action = vi.fn<Action>(async (previous) => answered(previous, { saved: true, items: [item('pages', 500), item('questions', 60, 1)] }));
    render(form(action));
    await type('questions', '60');
    await type('pages', '500');
    await save();
    expect(sent(action, 0)).toEqual({ questions: '60', 'questions.version': '0' });
    expect(field('questions').value).toBe('60');
    await type('questions', '1000');
    await save();
    expect(sent(action, 1)).toEqual({ questions: '1000', 'questions.version': '1' });
  });

  it('a conflict keeps what was typed, says why, and the next save is over the new version; an untouched field follows', async () => {
    const action = vi.fn<Action>(async (previous) =>
      answered(previous, { errors: { questions: 'mudou para 70' }, stale: ['questions'], items: [item('pages', 900, 1), item('questions', 70, 3)] }),
    );
    render(form(action));
    await type('questions', '60');
    await save();
    expect(field('questions').value).toBe('60');
    expect(screen.getByRole('alert').textContent).toBe('mudou para 70');
    expect(field('questions').getAttribute('aria-invalid')).toBe('true');
    expect(field('questions').getAttribute('aria-describedby')).toContain(screen.getByRole('alert').id);
    expect(field('pages').value).toBe('900');
    await save();
    expect(sent(action, 1)).toEqual({ questions: '60', 'questions.version': '3' });
  });

  it('a page read again while typing does not hide the change: the save is still over the older version', async () => {
    const action = vi.fn<Action>(async (previous) => answered(previous, {}));
    const { rerender } = render(form(action));
    await type('questions', '60');
    rerender(form(action, [item('pages', 800, 2), item('questions', 70, 1)]));
    expect(field('questions').value).toBe('60');
    expect(field('pages').value).toBe('800');
    await save();
    expect(sent(action, 0)).toEqual({ questions: '60', 'questions.version': '0' });
  });

  it('only the ceiling asks for the decimal keyboard', () => {
    const ceiling = { name: 'spending_ceiling', label: 'ceiling', unit: 'u', hint: 'h' } as const;
    render(<SettingsForm labelledBy="x" fields={[...FIELDS, ceiling]} items={[]} language="pt-BR" save="Salvar" action={vi.fn<Action>()} />);
    expect(['pages', 'questions', 'ceiling'].map((name) => field(name).inputMode)).toEqual(['numeric', 'numeric', 'decimal']);
  });

  it('a refusal keeps what was typed beside its reason, or under the card', async () => {
    const action = vi.fn<Action>(async (previous) =>
      answered(previous, previous.serial === 0 ? { errors: { pages: 'Digite um número inteiro.' } } : { error: 'Falhou.' }),
    );
    render(form(action));
    await type('pages', 'muitas');
    await save();
    expect(field('pages').value).toBe('muitas');
    expect(screen.getByRole('alert').textContent).toBe('Digite um número inteiro.');
    await save();
    expect(field('pages').value).toBe('muitas');
    expect(screen.getByRole('alert').textContent).toBe('Falhou.');
    expect(field('pages').getAttribute('aria-invalid')).toBe('false');
  });
});
