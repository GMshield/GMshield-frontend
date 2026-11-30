import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerRefresh = vi.fn();
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => routerRefresh(), push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

/** Story 7.5 part A: "Conflitos" on a rule artifact's page, its pills, its refresh while pending and its "Editar". */
const { RuleCheckSection } = await import('@/components/artifacts/RuleCheckSection');
const { ArtifactEditor } = await import('@/components/ArtifactEditor');
const { REFRESH_MS } = await import('@/components/useRefreshWhileMoving');
const { NO_ARTIFACT_EDIT } = await import('@/app/(signed-in)/campaigns/[id]/artifacts/form-state');
const { artifactEditorTexts, ruleCheckTexts } = await import('@/app/(signed-in)/campaigns/[id]/artifacts/texts');
const { translator } = await import('@/messages');
type ShownRuleCheck = import('@/components/artifacts/RuleCheckSection').ShownRuleCheck;
type State = { readonly serial: number; readonly done: boolean; readonly error: string | null };

const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';
const ARTIFACT = '0190a0b0-0000-7000-8000-000000000900';
const RECORD = '0190a0b0-0000-7000-8000-000000000700';
const t = translator('pt-BR');
const CONFLICT = {
  number: 1,
  recordId: RECORD,
  name: 'Ataque de Oportunidade',
  disagreement: 'A regra elimina o ataque de oportunidade.',
  reference: <p>Livro do Jogador.pdf, p. 195</p>,
  canOverride: true,
  overrideLabel: 'Marcar esta regra como substituição de «Ataque de Oportunidade»',
  editLabel: 'Editar esta regra, em conflito com «Ataque de Oportunidade»',
};
const OTHER = { ...CONFLICT, number: 2, recordId: '0190a0b0-0000-7000-8000-000000000701', name: 'Flanquear', overrideLabel: 'Marcar esta regra como substituição de «Flanquear»', editLabel: 'Editar esta regra, em conflito com «Flanquear»' };
const DONE: ShownRuleCheck = { state: 'done', failure: null, olderVersion: null, conflicts: [CONFLICT, OTHER] };

beforeEach(() => {
  routerRefresh.mockClear();
  vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(true);
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function answered(done: boolean, error: string | null = null) {
  return vi.fn(async (previous: State, form: FormData): Promise<State> => {
    void form;
    return { serial: previous.serial + 1, done, error };
  });
}

function section(check: ShownRuleCheck | null, actions: { start?: ReturnType<typeof answered>; override?: ReturnType<typeof answered> } = {}, canEdit = true) {
  return render(
    <RuleCheckSection
      campaignId={CAMPAIGN}
      artifactId={ARTIFACT}
      check={check}
      canEdit={canEdit}
      texts={ruleCheckTexts(t)}
      startAction={actions.start ?? answered(true)}
      overrideAction={actions.override ?? answered(true)}
    />,
  );
}

describe('"Conflitos" (Story 7.5 part A)', () => {
  it('"Verificar conflitos" sends the campaign and the artifact through its action', async () => {
    const start = answered(true);
    section(null, { start });
    const region = screen.getByRole('region', { name: 'Conflitos' });
    expect(region.textContent).toContain(t('artifacts.ruleCheck.intro'));

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Verificar conflitos' }));

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    const sent = start.mock.calls[0]![1];
    expect(sent.get('campaignId')).toBe(CAMPAIGN);
    expect(sent.get('artifactId')).toBe(ARTIFACT);
  });

  it('a refused start shows its text as an alert in the section', async () => {
    section(null, { start: answered(false, 'Só uma regra pode ser verificada contra as regras em escopo.') });
    await userEvent.setup().click(screen.getByRole('button', { name: 'Verificar conflitos' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Só uma regra pode ser verificada contra as regras em escopo.');
  });

  it('pending reads the page again every 5 s while visible and still offers "Verificar de novo"; once done it stops', () => {
    vi.useFakeTimers();
    const { rerender } = section({ state: 'pending', failure: null, olderVersion: null, conflicts: [] });
    expect(screen.getByRole('status').textContent).toBe('Verificando as regras em escopo…');
    // A check no worker takes stays pending: it can always be started again.
    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Verificar de novo']);
    act(() => vi.advanceTimersByTime(REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(2);

    rerender(
      <RuleCheckSection
        campaignId={CAMPAIGN}
        artifactId={ARTIFACT}
        check={DONE}
        canEdit
        texts={ruleCheckTexts(t)}
        startAction={answered(true)}
        overrideAction={answered(true)}
      />,
    );
    act(() => vi.advanceTimersByTime(3 * REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });

  it('"Marcar como substituição" sends that record; a refusal shows as an alert', async () => {
    const override = answered(false, 'Esse registro não pode ser substituído: escolha outro da lista.');
    section(DONE, { override });
    const row = screen.getByRole('list', { name: 'Regras em conflito' }).querySelector('li')!;
    expect(row.textContent).toContain('conflito');
    expect(row.textContent).toContain('Ataque de Oportunidade');
    expect(row.textContent).toContain('A regra elimina o ataque de oportunidade.');
    expect(row.textContent).toContain('Livro do Jogador.pdf, p. 195');

    await userEvent.setup().click(within(row).getByRole('button', { name: CONFLICT.overrideLabel }));

    await waitFor(() => expect(override).toHaveBeenCalledTimes(1));
    const sent = override.mock.calls[0]![1];
    expect([sent.get('campaignId'), sent.get('artifactId'), sent.get('recordId')]).toEqual([CAMPAIGN, ARTIFACT, RECORD]);
    // The refusal shows in the row it was for, not in the other row.
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Esse registro não pode ser substituído: escolha outro da lista.');
    expect(row.contains(alert)).toBe(true);
    const rows = screen.getByRole('list', { name: 'Regras em conflito' }).querySelectorAll('li');
    expect(rows[1]!.querySelector('[role="alert"]')).toBeNull();
  });

  it('"Marcar como substituição" is offered only where 5.5 allows it (canOverride); "Editar" still is', () => {
    section({ ...DONE, conflicts: [{ ...CONFLICT, canOverride: false }] });
    expect(screen.queryByRole('button', { name: CONFLICT.overrideLabel })).toBeNull();
    expect(screen.getByRole('button', { name: CONFLICT.editLabel })).toBeTruthy();
  });

  it('"Editar" opens the page\'s editor on the name; with no editor (an earlier version) there is none', async () => {
    render(
      <>
        <ArtifactEditor
          campaignId={CAMPAIGN}
          artifactId={ARTIFACT}
          version={1}
          values={{ recordType: 'rule', name: 'Sem ataques de oportunidade', fields: [], content: 'Nunca.' }}
          types={[{ key: 'rule', label: 'Regra' }]}
          texts={artifactEditorTexts(t)}
          action={vi.fn(async () => NO_ARTIFACT_EDIT)}
        />
        <RuleCheckSection
          campaignId={CAMPAIGN}
          artifactId={ARTIFACT}
          check={DONE}
          canEdit
          texts={ruleCheckTexts(t)}
          startAction={answered(true)}
          overrideAction={answered(true)}
        />
      </>,
    );
    expect(screen.queryByRole('form')).toBeNull();

    await userEvent.setup().click(screen.getByRole('button', { name: CONFLICT.editLabel }));

    const name = await screen.findByDisplayValue('Sem ataques de oportunidade');
    expect(document.activeElement).toBe(name);
    cleanup();

    section(DONE, {}, false);
    expect(screen.queryByRole('button', { name: CONFLICT.editLabel })).toBeNull();
    expect(screen.getByRole('button', { name: CONFLICT.overrideLabel })).toBeTruthy();
  });

  it('a failed check says its sentence and an older one names its version, each with "Verificar de novo"', () => {
    section({ state: 'failed', failure: 'O provedor de IA recusou esta verificação.', olderVersion: 'Verificada na versão 1. A regra mudou desde então.', conflicts: [] });
    const region = screen.getByRole('region', { name: 'Conflitos' });
    expect(region.textContent).toContain('O provedor de IA recusou esta verificação.');
    expect(region.textContent).toContain('Verificada na versão 1.');
    expect(within(region).getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
  });
});
