import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Story 5.1: a new artifact's form, its record body shared with a record's correction (test/record-correction.test.tsx). */
const { ArtifactForm } = await import('@/components/ArtifactForm');
type ArtifactFormState = import('@/app/(signed-in)/campaigns/[id]/artifacts/form-state').ArtifactFormState;

const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';

afterEach(() => {
  cleanup();
});

describe("a new artifact's form (Story 5.1)", () => {
  it('posts what is shown, keeps what was typed after a refusal, shows it under its part and moves the focus there', async () => {
    const user = userEvent.setup();
    const sent: FormData[] = [];
    const action = vi.fn(async (previous: ArtifactFormState, form: FormData): Promise<ArtifactFormState> => {
      sent.push(form);
      return { serial: previous.serial + 1, values: previous.values, error: 'O valor do campo precisa ter de 1 a 8000 caracteres.', field: 'fieldValue:0' };
    });
    render(
      <ArtifactForm
        campaignId={CAMPAIGN}
        types={[
          { key: 'item', label: 'Item' },
          { key: 'note', label: 'Nota' },
        ]}
        texts={{
          name: 'Nome',
          type: 'Tipo',
          fields: 'Campos',
          fieldName: 'Nome do campo',
          fieldValue: 'Valor',
          fieldNameOf: 'Nome do campo {number}',
          fieldValueOf: 'Valor do campo {number}',
          noFields: 'Nenhum campo.',
          addField: 'Adicionar campo',
          removeField: 'Remover campo',
          removeFieldOf: 'Remover campo {number}',
          form: 'Novo artefato',
          content: 'Conteúdo',
          save: 'Salvar',
          cancel: 'Cancelar',
        }}
        initial={{ serial: 0, values: { recordType: 'note', name: '', fields: [], content: '' }, error: null, field: null }}
        cancelHref={`/campaigns/${CAMPAIGN}?tab=artifacts`}
        action={action}
        language="pt-BR"
      />,
    );
    // The focus starts on the name.
    expect(document.activeElement).toBe(screen.getByLabelText('Nome'));
    await user.type(screen.getByLabelText('Nome'), 'Espada de Kael');
    await user.selectOptions(screen.getByLabelText('Tipo'), 'item');
    await user.click(screen.getByRole('button', { name: 'Adicionar campo' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Nome do campo 1'));
    await user.type(screen.getByLabelText('Nome do campo 1'), 'Dano');
    await user.type(screen.getByLabelText('Conteúdo'), 'Forjada no norte.');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(action).toHaveBeenCalledTimes(1);
    const posted = sent[0]!;
    expect(posted.get('campaignId')).toBe(CAMPAIGN);
    expect(posted.get('name')).toBe('Espada de Kael');
    expect(posted.get('recordType')).toBe('item');
    expect(posted.getAll('fieldName')).toEqual(['Dano']);
    expect(posted.getAll('fieldValue')).toEqual(['']);
    expect(posted.get('content')).toBe('Forjada no norte.');
    // The refusal under the field's value, with what was typed kept, and the focus on it.
    const value = screen.getByLabelText('Valor do campo 1');
    // An effect moves the focus once the refusal is shown: wait for it, then read the rest.
    await waitFor(() => expect(document.activeElement).toBe(value));
    expect(value.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(value.getAttribute('aria-describedby')!)?.textContent).toBe('O valor do campo precisa ter de 1 a 8000 caracteres.');
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Espada de Kael');
    expect((screen.getByLabelText('Conteúdo') as HTMLTextAreaElement).value).toBe('Forjada no norte.');
    expect(screen.getByRole('link', { name: 'Cancelar' }).getAttribute('href')).toBe(`/campaigns/${CAMPAIGN}?tab=artifacts`);
  });

  it('shows a refusal of the content under it', async () => {
    const user = userEvent.setup();
    const action = vi.fn(async (previous: ArtifactFormState): Promise<ArtifactFormState> => ({
      serial: previous.serial + 1,
      values: previous.values,
      error: 'O conteúdo pode ter até 20000 caracteres.',
      field: 'content',
    }));
    render(
      <ArtifactForm
        campaignId={CAMPAIGN}
        types={[{ key: 'note', label: 'Nota' }]}
        texts={{
          name: 'Nome',
          type: 'Tipo',
          fields: 'Campos',
          fieldName: 'Nome do campo',
          fieldValue: 'Valor',
          fieldNameOf: 'Nome do campo {number}',
          fieldValueOf: 'Valor do campo {number}',
          noFields: 'Nenhum campo.',
          addField: 'Adicionar campo',
          removeField: 'Remover campo',
          removeFieldOf: 'Remover campo {number}',
          form: 'Novo artefato',
          content: 'Conteúdo',
          save: 'Salvar',
          cancel: 'Cancelar',
        }}
        initial={{ serial: 0, values: { recordType: 'note', name: 'Nota', fields: [], content: '' }, error: null, field: null }}
        cancelHref="/campaigns"
        action={action}
        language="pt-BR"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    const content = screen.getByLabelText('Conteúdo');
    // An effect moves the focus once the refusal is shown: wait for it, then read the rest.
    await waitFor(() => expect(document.activeElement).toBe(content));
    expect(content.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('O conteúdo pode ter até 20000 caracteres.');
  });
});

describe("a rule checked before the form saves it (Story 7.5 part B)", () => {
  const CHECK_ID = '0190a0b0-0000-7000-8000-000000000a01';
  const RECORD = '0190a0b0-0000-7000-8000-000000000700';
  const OTHER = '0190a0b0-0000-7000-8000-000000000701';
  type Calls = import('@/client/ruleCheck').RuleCheckCalls;
  type Conflict = import('@/client/ruleCheck').RuleCheckConflict;

  function conflict(number: number, recordId: string, name: string, tier: 'system' | 'campaign'): Conflict {
    return {
      number,
      recordId,
      recordType: 'rule',
      name,
      disagreement: `A regra contradiz ${name}.`,
      reference: {
        number,
        kind: 'record',
        recordId,
        recordType: 'rule',
        name,
        fields: [],
        materialName: 'Livro do Jogador.pdf',
        sectionPath: ['Combate'],
        page: 195,
        passageIds: ['0190a0b0-0000-7000-8000-000000000009'],
        removed: false,
        tier,
      },
    } as Conflict;
  }

  function calls(conflicts: Conflict[] | null): Calls & { start: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> } {
    return {
      start: vi.fn(async () => ({ ok: true as const, id: CHECK_ID })),
      read: vi.fn(async () =>
        conflicts === null
          ? { ok: true as const, check: { id: CHECK_ID, state: 'pending' as const, version: null, conflicts: [] } }
          : { ok: true as const, check: { id: CHECK_ID, state: 'done' as const, version: null, conflicts } },
      ),
    };
  }

  function form(checkCalls: Calls, recordType = 'rule') {
    const sent: FormData[] = [];
    const action = vi.fn(async (previous: ArtifactFormState, posted: FormData): Promise<ArtifactFormState> => {
      sent.push(posted);
      return { serial: previous.serial + 1, values: previous.values, error: null, field: null };
    });
    render(
      <ArtifactForm
        campaignId={CAMPAIGN}
        types={[
          { key: 'rule', label: 'Regra' },
          { key: 'item', label: 'Item' },
        ]}
        texts={{
          name: 'Nome',
          type: 'Tipo',
          fields: 'Campos',
          fieldName: 'Nome do campo',
          fieldValue: 'Valor',
          fieldNameOf: 'Nome do campo {number}',
          fieldValueOf: 'Valor do campo {number}',
          noFields: 'Nenhum campo.',
          addField: 'Adicionar campo',
          removeField: 'Remover campo',
          removeFieldOf: 'Remover campo {number}',
          form: 'Novo artefato',
          content: 'Conteúdo',
          save: 'Salvar',
          cancel: 'Cancelar',
        }}
        initial={{ serial: 0, values: { recordType, name: 'Sem ataques', fields: [], content: 'Nunca.' }, error: null, field: null }}
        cancelHref="/campaigns"
        action={action}
        language="pt-BR"
        checkCalls={checkCalls}
      />,
    );
    return { action, sent };
  }

  function result() {
    return within(screen.getByRole('region', { name: 'Conflitos' }));
  }

  it('the first "Salvar" checks instead of saving, and "Salvar assim" shows at once and saves naming the check', async () => {
    const user = userEvent.setup();
    const checkCalls = calls(null);
    const { action, sent } = form(checkCalls);

    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    expect(action).not.toHaveBeenCalled();
    expect(checkCalls.start).toHaveBeenCalledWith(CAMPAIGN, { name: 'Sem ataques', fields: [], content: 'Nunca.' });
    expect(result().getByRole('status').textContent).toBe('Verificando as regras em escopo…');
    await user.click(result().getByRole('button', { name: 'Salvar assim' }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]!.get('ruleCheckId')).toBe(CHECK_ID);
    expect(sent[0]!.get('overrides')).toBeNull();
    expect(sent[0]!.get('name')).toBe('Sem ataques');
  });

  it('shows each conflict with its three pills: the override saves naming the record, "Editar" goes to the content', async () => {
    const user = userEvent.setup();
    const checkCalls = calls([conflict(1, RECORD, 'Ataque de Oportunidade', 'system'), conflict(2, OTHER, 'Críticos dobrados', 'campaign')]);
    const { action, sent } = form(checkCalls);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    const rows = await screen.findByRole('list', { name: 'Regras em conflito' }, { timeout: 3000 });
    expect(checkCalls.read).toHaveBeenCalledWith(CHECK_ID, expect.anything());
    const [first, second] = [...rows.children] as HTMLElement[];
    expect(first!.textContent).toContain('conflito');
    expect(first!.textContent).toContain('A regra contradiz Ataque de Oportunidade.');
    // Only a live record of the system tier can be overridden.
    expect(within(second!).queryByRole('button', { name: /substituição/ })).toBeNull();
    expect(within(second!).getByRole('button', { name: 'Salvar esta regra assim, apesar do conflito com «Críticos dobrados»' })).toBeTruthy();
    await user.click(within(first!).getByRole('button', { name: 'Editar esta regra, em conflito com «Ataque de Oportunidade»' }));
    expect(document.activeElement).toBe(screen.getByLabelText('Conteúdo'));
    expect(action).not.toHaveBeenCalled();

    await user.click(within(first!).getByRole('button', { name: 'Marcar esta regra como substituição de «Ataque de Oportunidade»' }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]!.get('ruleCheckId')).toBe(CHECK_ID);
    expect(sent[0]!.get('overrides')).toBe(RECORD);
    // Answered (refused), the record is not named again by the next save.
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    expect(sent[1]!.get('overrides')).toBeNull();
    expect(sent[1]!.get('ruleCheckId')).toBe(CHECK_ID);
  });

  it('a change hides the result, so the next "Salvar" checks again', async () => {
    const user = userEvent.setup();
    const checkCalls = calls([]);
    const { action } = form(checkCalls);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Nenhuma regra em escopo contradiz esta.', {}, { timeout: 3000 })).toBeTruthy();

    await user.type(screen.getByLabelText('Conteúdo'), ' Nunca mesmo.');

    expect(screen.queryByRole('region', { name: 'Conflitos' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(checkCalls.start).toHaveBeenCalledTimes(2);
    expect(checkCalls.start).toHaveBeenLastCalledWith(CAMPAIGN, { name: 'Sem ataques', fields: [], content: 'Nunca. Nunca mesmo.' });
    expect(action).not.toHaveBeenCalled();
  });

  it('after 90 s of a pending check it says the check goes on, and "Salvar assim" still saves', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const checkCalls = calls(null);
      const { action, sent } = form(checkCalls);
      await user.click(screen.getByRole('button', { name: 'Salvar' }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(91_000);
      });
      expect(result().getByRole('status').textContent).toBe('A verificação continua; o resultado aparece na página do artefato depois de salvar.');
      const reads = checkCalls.read.mock.calls.length;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(checkCalls.read.mock.calls.length).toBe(reads);
      await user.click(result().getByRole('button', { name: 'Salvar assim' }));
      await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
      expect(sent[0]!.get('ruleCheckId')).toBe(CHECK_ID);
    } finally {
      vi.useRealTimers();
    }
  });

  it('"Salvar assim" and the override, pressed while the start is under way, wait for its id and post it', async () => {
    const user = userEvent.setup();
    let answer: (value: { ok: true; id: string }) => void = () => undefined;
    const checkCalls = calls(null);
    checkCalls.start.mockReturnValueOnce(new Promise((resolve) => {
      answer = resolve;
    }));
    const { action, sent } = form(checkCalls);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));

    await user.click(result().getByRole('button', { name: 'Salvar assim' }));
    expect(action).not.toHaveBeenCalled();
    await act(async () => answer({ ok: true, id: CHECK_ID }));

    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    expect(sent[0]!.get('ruleCheckId')).toBe(CHECK_ID);
    expect(checkCalls.read).not.toHaveBeenCalled();
  });

  it('a failed check says why and is read no more; a 403 read and a refused start end it too', async () => {
    const user = userEvent.setup();
    const failing = calls(null);
    failing.read.mockResolvedValue({ ok: true, check: { id: CHECK_ID, state: 'failed', code: 'model.refused', version: null, conflicts: [] } });
    form(failing);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await result().findByText('O provedor de IA recusou esta verificação.', {}, { timeout: 3000 })).toBeTruthy();
    expect(result().getByRole('button', { name: 'Salvar assim' })).toBeTruthy();
    const reads = failing.read.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(failing.read.mock.calls.length).toBe(reads);
    cleanup();

    const forbidden = calls(null);
    forbidden.read.mockResolvedValue({ ok: false, status: 403, problem: { category: 'session', code: 'session.required', params: {} } });
    form(forbidden);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await result().findByText('A verificação não terminou.', {}, { timeout: 3000 })).toBeTruthy();
    expect(forbidden.read).toHaveBeenCalledTimes(1);
    cleanup();

    const down = calls(null);
    down.start.mockResolvedValueOnce({ ok: false, status: 503, problem: { status: 503, category: 'server', code: 'server.unavailable', params: {} } });
    const { action } = form(down);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await result().findByText('A verificação não terminou.')).toBeTruthy();
    expect(action).not.toHaveBeenCalled();
  });

  it('another type saves at once, and a check refused for a value lets the save say it', async () => {
    const user = userEvent.setup();
    const item = calls([]);
    const first = form(item, 'item');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(first.action).toHaveBeenCalledTimes(1));
    expect(item.start).not.toHaveBeenCalled();
    expect(first.sent[0]!.get('ruleCheckId')).toBeNull();
    cleanup();

    const refused: Calls = {
      start: vi.fn(async () => ({ ok: false as const, status: 400, problem: { category: 'request', code: 'request.invalid', params: { field: 'name' } } })),
      read: vi.fn(),
    };
    const second = form(refused);
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(second.action).toHaveBeenCalledTimes(1));
    expect(second.sent[0]!.get('ruleCheckId')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Conflitos' })).toBeNull();
  });
});
