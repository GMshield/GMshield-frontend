import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerRefresh = vi.fn();
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => routerRefresh(), push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

const { ProposalList } = await import('@/components/ProposalList');
const { ProposalsHeader } = await import('@/components/ProposalsHeader');
const { TargetCombobox, matchingOptions, searchForm } = await import('@/components/TargetCombobox');
const { GuideProvider, useGuides } = await import('@/components/guides/GuideProvider');
type ProposalDecisionState = import('@/components/ProposalList').ProposalDecisionState;
type ProposalApproveAllState = import('@/components/ProposalList').ProposalApproveAllState;
type Proposal = import('@/server/library').Proposal;
const { REFRESH_MS } = await import('@/components/useRefreshWhileMoving');
const { approveAllTexts, proposalItem, proposalListTexts, termRow } = await import('@/app/(signed-in)/systems/rows');
const { installDialogStandIn } = await import('./support/dialog');
const { translator } = await import('@/messages');
const ptBR = (await import('@/messages/pt-BR.json')).default;

const PROPOSAL = '0190a0b0-0000-7000-8000-000000000800';
const TERM_PROPOSAL = '0190a0b0-0000-7000-8000-000000000801';
const TERM = '0190a0b0-0000-7000-8000-000000000811';
const SPELL = '0190a0b0-0000-7000-8000-000000000601';
const MATERIAL = '0190a0b0-0000-7000-8000-000000000004';
const SYSTEM = '0190a0b0-0000-7000-8000-000000000001';

const TALENT = {
  id: PROPOSAL,
  systemId: SYSTEM,
  materialId: MATERIAL,
  materialName: 'Guia do Mestre.pdf',
  kind: 'record_type' as const,
  name: 'Talento',
  definition: null,
  examples: [
    { page: 40, quote: 'Talentos são habilidades especiais' },
    { page: 42, quote: 'Cada talento tem um pré-requisito' },
  ],
  state: 'pending' as const,
  version: 0,
  advice: null,
};
const HIT_POINTS = {
  ...TALENT,
  id: TERM_PROPOSAL,
  kind: 'term' as const,
  name: 'PV',
  definition: 'Pontos de Vida (PV) medem a saúde do personagem.',
  examples: [{ page: 12, quote: 'Pontos de Vida (PV)' }],
};
const TARGETS = { record_type: [{ id: SPELL, label: 'Magia' }], term: [{ id: TERM, label: 'Pontos de Vida' }] };
const TEXTS = { ...ptBR.systems.proposals, noTargets: ptBR.systems.proposals.noTerms };

// jsdom has no modal dialogs.
installDialogStandIn();

beforeEach(() => {
  routerRefresh.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe('the proposal rows (Story 4.4)', () => {
  const t = translator('pt-BR');

  function list(action: (previous: ProposalDecisionState, form: FormData) => Promise<ProposalDecisionState>) {
    return render(
      <ProposalList
        label="Propostas de ontologia deste sistema"
        items={[proposalItem(TALENT, t, TARGETS), proposalItem(HIT_POINTS, t, TARGETS)]}
        texts={TEXTS}
        action={action}
        language="pt-BR"
      />,
    );
  }

  it('shows each name, kind, origin, definition and examples with their pages', () => {
    list(vi.fn());
    const rows = within(screen.getByRole('list', { name: 'Propostas de ontologia deste sistema' })).getAllByRole('listitem');
    const talent = rows.find((row) => row.textContent?.startsWith('Talento'))!;
    expect(talent.textContent).toContain('Tipo de registro');
    expect(talent.textContent).toContain('De Guia do Mestre.pdf');
    expect(within(talent).getByRole('list', { name: 'Exemplos do material' }).textContent).toBe(
      '«Talentos são habilidades especiais», p. 40«Cada talento tem um pré-requisito», p. 42',
    );
    const hp = rows.find((row) => row.textContent?.startsWith('PV'))!;
    expect(hp.textContent).toContain('Termo');
    expect(hp.textContent).toContain('Definição: Pontos de Vida (PV) medem a saúde do personagem.');
    // A material that is gone, and a material in several systems.
    expect(proposalItem({ ...TALENT, materialId: null, materialName: null }, t, TARGETS).detail).toBe('De material removido');
    expect(proposalItem(TALENT, t, TARGETS, 'Pathfinder').detail).toBe('De Guia do Mestre.pdf, em Pathfinder');
  });

  it('every decision works from the keyboard alone: approve, rename and approve, merge, reject', async () => {
    const user = userEvent.setup();
    const sent: Record<string, string>[] = [];
    const action = vi.fn(async (previous: ProposalDecisionState, data: FormData): Promise<ProposalDecisionState> => {
      sent.push(Object.fromEntries([...data.entries()].map(([key, value]) => [key, String(value)])));
      return { error: null, stale: false, serial: previous.serial + 1 };
    });
    list(action);
    const talent = screen.getByRole('group', { name: 'Decidir sobre «Talento»' });

    // Aprovar: Tab reaches it first, Enter presses it.
    await user.tab();
    expect(document.activeElement).toBe(within(talent).getByRole('button', { name: 'Aprovar' }));
    await user.keyboard('{Enter}');
    expect(sent.at(-1)).toEqual({ id: PROPOSAL, version: '0', decision: 'approve' });

    // Renomear: the field opens with the focus in it; Enter approves under the typed name.
    await user.tab();
    await user.keyboard('{Enter}');
    const field = screen.getByRole('textbox', { name: 'Novo nome para «Talento»' });
    expect(document.activeElement).toBe(field);
    await user.clear(field);
    await user.keyboard('Feat{Enter}');
    expect(sent.at(-1)).toEqual({ id: PROPOSAL, version: '0', decision: 'rename', name: 'Feat' });
    // "Cancelar" closes it and gives the focus back to "Renomear".
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Decidir sobre «Talento»' })).getByRole('button', { name: 'Renomear' }));

    // Mesclar: a field that searches the system's types (for a type proposal); "Mesclar" waits for a choice.
    await user.tab();
    await user.keyboard('{Enter}');
    const search = screen.getByRole('combobox', { name: 'Mesclar «Talento» em (digite para buscar)' });
    expect(document.activeElement).toBe(search);
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Magia']);
    const mergeInto = () => within(search.closest('form')!).getByRole('button', { name: 'Mesclar' }) as HTMLButtonElement;
    expect(mergeInto().disabled).toBe(true);
    // Typed without its capital: Enter chooses the option found, and Enter again sends the form.
    await user.keyboard('mag{Enter}');
    expect((search as HTMLInputElement).value).toBe('Magia');
    expect(mergeInto().disabled).toBe(false);
    await user.keyboard('{Enter}');
    expect(sent.at(-1)).toEqual({ id: PROPOSAL, version: '0', decision: 'merge', target: SPELL });
    // Esc, the list closed, gives the form up and the focus back to "Mesclar".
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Decidir sobre «Talento»' })).getByRole('button', { name: 'Mesclar' }));

    // Rejeitar: the next stop after "Mesclar".
    await user.tab();
    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Decidir sobre «Talento»' })).getByRole('button', { name: 'Rejeitar' }));
    await user.keyboard('{Enter}');
    expect(sent.at(-1)).toEqual({ id: PROPOSAL, version: '0', decision: 'reject' });

    // A term proposal merges into the system's terms.
    await user.click(within(screen.getByRole('group', { name: 'Decidir sobre «PV»' })).getByRole('button', { name: 'Mesclar' }));
    expect(screen.getByRole('combobox', { name: 'Mesclar «PV» em (digite para buscar)' })).toBeTruthy();
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Pontos de Vida']);
  });

  it('when a decided row leaves while its pill held the focus, the focus goes to the row now in its place', () => {
    const third = { ...TALENT, id: '0190a0b0-0000-7000-8000-000000000802', name: 'Antecedente' };
    const rows = [TALENT, HIT_POINTS, third].map((proposal) => proposalItem(proposal, t, TARGETS));
    const props = { label: 'Propostas', texts: TEXTS, action: vi.fn(), language: 'pt-BR' as const };
    const { rerender } = render(<ProposalList {...props} items={rows} />);
    within(screen.getByRole('group', { name: 'Decidir sobre «PV»' })).getByRole('button', { name: 'Rejeitar' }).focus();

    rerender(<ProposalList {...props} items={[rows[0]!, rows[2]!]} />);

    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Decidir sobre «Antecedente»' })).getByRole('button', { name: 'Aprovar' }));
    // The last row gone: the focus goes to the row that is last now.
    within(screen.getByRole('group', { name: 'Decidir sobre «Antecedente»' })).getByRole('button', { name: 'Aprovar' }).focus();
    rerender(<ProposalList {...props} items={[rows[0]!]} />);
    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Decidir sobre «Talento»' })).getByRole('button', { name: 'Aprovar' }));
  });

  it('a stale answer says the item changed in another tab and offers the current version; a refusal stays by the row', async () => {
    const user = userEvent.setup();
    list(async (previous) => ({ error: null, stale: true, serial: previous.serial + 1 }));
    await user.click(within(screen.getByRole('group', { name: 'Decidir sobre «Talento»' })).getByRole('button', { name: 'Aprovar' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Este item mudou em outra aba.');
    await user.click(within(alert).getByRole('button', { name: 'Ver a versão atual' }));
    expect(routerRefresh).toHaveBeenCalledOnce();

    cleanup();
    list(async (previous) => ({ error: 'O nome precisa ter de 1 a 120 caracteres.', stale: false, serial: previous.serial + 1 }));
    await user.click(within(screen.getByRole('group', { name: 'Decidir sobre «PV»' })).getByRole('button', { name: 'Rejeitar' }));
    expect((await screen.findByRole('alert')).textContent).toBe('O nome precisa ter de 1 a 120 caracteres.');
  });

  it('a term with no term to merge into says so, and an approved term reads with its definition, other names and origin', async () => {
    const user = userEvent.setup();
    render(
      <ProposalList
        label="Propostas"
        items={[proposalItem(HIT_POINTS, t, { record_type: [], term: [] })]}
        texts={TEXTS}
        action={vi.fn()}
        language="pt-BR"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Mesclar' }));
    expect(screen.getByText('Este sistema ainda não tem termos para mesclar. Aprove um termo primeiro.')).toBeTruthy();
    expect((screen.getAllByRole('button', { name: 'Mesclar' }).at(-1) as HTMLButtonElement).disabled).toBe(true);

    const term = {
      id: TERM,
      name: 'Pontos de Vida',
      definition: 'medem a saúde',
      aliases: ['PV', 'HP'],
      origin: { kind: 'proposal' as const, proposalId: PROPOSAL, materialId: null, materialName: null },
      version: 0,
    };
    expect(termRow(term, t)).toEqual({
      id: TERM,
      label: 'Pontos de Vida',
      detail: 'medem a saúde · Também chamado: PV, HP · De material removido',
      href: null,
      state: null,
    });
  });
});

describe('the model\'s suggestion for a proposal whose name is taken (approve all, 2026-12-12)', () => {
  const t = translator('pt-BR');
  const texts = proposalListTexts('pt-BR');
  const REASON = 'O termo «Pontos de Vida» já é chamado de «PV» neste sistema.';
  const advised = (advice: Proposal['advice'], proposal: Proposal = HIT_POINTS) => proposalItem({ ...proposal, advice }, t, TARGETS);
  const ready = { state: 'ready' as const, action: null, name: null, targetId: null, targetName: null, reason: REASON };
  const recording = () => {
    const sent: Record<string, string>[] = [];
    const action = vi.fn(async (previous: ProposalDecisionState, data: FormData): Promise<ProposalDecisionState> => {
      sent.push(Object.fromEntries([...data.entries()].map(([key, value]) => [key, String(value)])));
      return { error: null, stale: false, serial: previous.serial + 1 };
    });
    return { sent, action };
  };

  it('a rename, a merge and a rejection each read as a sentence with the reason, and "Aplicar sugestão" posts the row\'s own decision', async () => {
    const user = userEvent.setup();
    const { sent, action } = recording();
    const third = { ...TALENT, id: '0190a0b0-0000-7000-8000-000000000802', name: 'Antecedente' };
    render(
      <ProposalList
        label="Propostas"
        items={[
          advised({ ...ready, action: 'rename', name: ' Talento de combate ' }, TALENT),
          advised({ ...ready, action: 'merge', targetId: TERM, targetName: 'Pontos de Vida' }),
          advised({ ...ready, action: 'reject', reason: null }, third),
        ]}
        texts={texts}
        action={action}
        language="pt-BR"
      />,
    );

    const rename = screen.getByRole('group', { name: 'Sugestão para «Talento»' });
    expect(rename.textContent).toContain('Sugestão: renomear para «Talento de combate»');
    expect(rename.textContent).toContain(REASON);
    const merge = screen.getByRole('group', { name: 'Sugestão para «PV»' });
    expect(merge.textContent).toContain('Sugestão: mesclar em «Pontos de Vida»');
    const reject = screen.getByRole('group', { name: 'Sugestão para «Antecedente»' });
    expect(reject.textContent).toBe('Sugestão: rejeitarAplicar sugestão');
    // The four pills stay under each suggestion.
    expect(within(screen.getByRole('group', { name: 'Decidir sobre «PV»' })).getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Aprovar',
      'Renomear',
      'Mesclar',
      'Rejeitar',
    ]);

    // From the keyboard: the suggestion's button comes first in its row.
    await user.tab();
    expect(document.activeElement).toBe(within(rename).getByRole('button', { name: 'Aplicar sugestão' }));
    await user.keyboard('{Enter}');
    expect(sent.at(-1)).toEqual({ id: PROPOSAL, version: '0', decision: 'rename', name: 'Talento de combate' });
    await user.click(within(merge).getByRole('button', { name: 'Aplicar sugestão' }));
    expect(sent.at(-1)).toEqual({ id: TERM_PROPOSAL, version: '0', decision: 'merge', target: TERM });
    await user.click(within(reject).getByRole('button', { name: 'Aplicar sugestão' }));
    expect(sent.at(-1)).toEqual({ id: third.id, version: '0', decision: 'reject' });
  });

  it('a term whose name is taken is offered no merge: "Mesclar" says to rename or reject it; a type still merges', async () => {
    const user = userEvent.setup();
    const taken = ptBR.systems.proposals.mergeTaken;
    // Known by its suggestion, whatever its state, or by a term of the same name.
    expect(advised({ ...ready, state: 'pending' })).toMatchObject({ targets: [], mergeRefused: taken });
    expect(proposalItem({ ...HIT_POINTS, name: ' pontos de vida' }, t, TARGETS)).toMatchObject({ targets: [], mergeRefused: taken });
    expect(proposalItem(HIT_POINTS, t, TARGETS)).toMatchObject({ targets: TARGETS.term, mergeRefused: null });
    expect(advised({ ...ready, action: 'reject' }, TALENT)).toMatchObject({ targets: TARGETS.record_type, mergeRefused: null });

    render(<ProposalList label="Propostas" items={[advised({ ...ready, action: 'reject' })]} texts={texts} action={vi.fn()} language="pt-BR" />);
    await user.click(screen.getByRole('button', { name: 'Mesclar' }));
    expect(screen.getByText(taken)).toBeTruthy();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('a suggestion applied on a version that moved says so by the row, as its pills do', async () => {
    const user = userEvent.setup();
    render(
      <ProposalList
        label="Propostas"
        items={[advised({ ...ready, action: 'reject' })]}
        texts={texts}
        action={async (previous) => ({ error: null, stale: true, serial: previous.serial + 1 })}
        language="pt-BR"
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Aplicar sugestão' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Este item mudou em outra aba.');
  });

  it('while a suggestion is asked for the row says so and the page reads itself again every 5 s; once none waits it stops', () => {
    vi.useFakeTimers();
    const props = { label: 'Propostas', texts, action: vi.fn(), language: 'pt-BR' as const };
    const pending = { state: 'pending' as const, action: null, name: null, targetId: null, targetName: null, reason: null };
    const { rerender } = render(<ProposalList {...props} items={[proposalItem(TALENT, t, TARGETS), advised(pending)]} />);
    const group = screen.getByRole('group', { name: 'Sugestão para «PV»' });
    expect(group.textContent).toBe('Buscando uma sugestão…');
    expect(group.getAttribute('aria-live')).toBe('polite');
    expect(within(group).queryByRole('button')).toBeNull();
    act(() => vi.advanceTimersByTime(2 * REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(2);

    // The same row, now with its suggestion: the region that waited holds it, and nothing is read again.
    rerender(<ProposalList {...props} items={[proposalItem(TALENT, t, TARGETS), advised({ ...ready, action: 'reject' })]} />);
    expect(screen.getByRole('group', { name: 'Sugestão para «PV»' })).toBe(group);
    expect(group.textContent).toContain('Sugestão: rejeitar');
    act(() => vi.advanceTimersByTime(3 * REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(2);
  });

  it('a list with no suggestion pending never reads the page again', () => {
    vi.useFakeTimers();
    render(<ProposalList label="Propostas" items={[proposalItem(TALENT, t, TARGETS)]} texts={texts} action={vi.fn()} language="pt-BR" />);
    act(() => vi.advanceTimersByTime(3 * REFRESH_MS));
    expect(routerRefresh).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Sugestão para «Talento»' })).toBeNull();
  });

  it('a failed suggestion is one quiet line; one that cannot be applied reads as failed; an older backend\'s proposal has none', () => {
    const failed = { state: 'failed' as const, action: null, name: null, targetId: null, targetName: null, reason: null };
    expect(advised(failed).advice).toEqual({ state: 'failed' });
    // Ready, but with nothing its button could post.
    expect(advised({ ...ready, action: 'rename', name: '  ' }).advice).toEqual({ state: 'failed' });
    expect(advised({ ...ready, action: 'merge' }).advice).toEqual({ state: 'failed' });
    expect(advised({ ...ready, action: null }).advice).toEqual({ state: 'failed' });
    // A merge target without its name is named as the merge choices name it, or the suggestion cannot be shown.
    expect(advised({ ...ready, action: 'merge', targetId: TERM }).advice).toMatchObject({ text: 'Sugestão: mesclar em «Pontos de Vida»', target: TERM });
    expect(advised({ ...ready, action: 'merge', targetId: SPELL }).advice).toEqual({ state: 'failed' });
    // A backend older than contract 1.96.0 sends no `advice`; a state not known here shows nothing either.
    const older: Partial<Proposal> = { ...HIT_POINTS };
    delete older.advice;
    expect(proposalItem(older as Proposal, t, TARGETS).advice).toBeNull();
    expect(advised({ ...failed, state: 'later' as 'failed' }).advice).toBeNull();

    render(<ProposalList label="Propostas" items={[advised(failed)]} texts={texts} action={vi.fn()} language="pt-BR" />);
    const group = screen.getByRole('group', { name: 'Sugestão para «PV»' });
    expect(group.textContent).toBe('Não foi possível sugerir uma saída para esta proposta. Decida pelos botões abaixo.');
    expect(within(group).queryByRole('button')).toBeNull();
  });
});

describe('"Aprovar todas" above the proposals (approve all, 2026-12-12)', () => {
  const t = translator('pt-BR');
  const dialog = () => document.querySelector('dialog')!;

  function list(action: (previous: ProposalApproveAllState, form: FormData) => Promise<ProposalApproveAllState>, total = 12) {
    return render(
      <ProposalList
        label="Propostas"
        items={[proposalItem(TALENT, t, TARGETS)]}
        texts={proposalListTexts('pt-BR')}
        action={vi.fn()}
        approveAll={{ action, scope: 'system', id: SYSTEM, texts: approveAllTexts(t, total) }}
        language="pt-BR"
      />,
    );
  }

  it('the confirmation names how many will be approved, and the oldest 200 when there are more', () => {
    expect(approveAllTexts(t, 12).consequence).toBe(
      'As 12 propostas pendentes serão aprovadas com o nome proposto. As que tiverem um nome já em uso continuam na lista, cada uma com uma sugestão de como resolver.',
    );
    expect(approveAllTexts(t, 1).consequence).toContain('A proposta pendente será aprovada com o nome proposto.');
    expect(approveAllTexts(t, 200).consequence).toContain('As 200 propostas pendentes');
    expect(approveAllTexts(t, 230).consequence).toContain('As 200 propostas mais antigas, das 230 pendentes,');
    expect(approveAllTexts(translator('en'), 230).consequence).toContain('The 200 oldest of the 230 pending proposals');
  });

  it('from the keyboard: the pill opens the confirmation, Esc leaves everything as it was, and confirming posts whose proposals to approve', async () => {
    const user = userEvent.setup();
    const sent: Record<string, string>[] = [];
    list(async (_previous, data) => {
      sent.push(Object.fromEntries([...data.entries()].map(([key, value]) => [key, String(value)])));
      return { error: null };
    });
    // The first stop of the list, before any row's pill.
    await user.tab();
    const pill = screen.getByRole('button', { name: 'Aprovar todas' });
    expect(document.activeElement).toBe(pill);
    expect(pill.getAttribute('aria-haspopup')).toBe('dialog');
    await user.keyboard('{Enter}');
    expect(dialog().hasAttribute('open')).toBe(true);
    expect(dialog().textContent).toContain('Aprovar todas as propostas?');
    expect(dialog().textContent).toContain('As 12 propostas pendentes serão aprovadas com o nome proposto.');
    await user.keyboard('{Escape}');
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(sent).toEqual([]);

    await user.click(pill);
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar todas' }));
    expect(dialog().hasAttribute('open')).toBe(false);
    expect(sent).toEqual([{ scope: 'system', id: SYSTEM }]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a refusal shows under the pill; a list without the action has no pill', async () => {
    const user = userEvent.setup();
    list(async () => ({ error: 'Muitos pedidos em pouco tempo.' }));
    await user.click(screen.getByRole('button', { name: 'Aprovar todas' }));
    await user.click(within(dialog()).getByRole('button', { name: 'Aprovar todas' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Muitos pedidos em pouco tempo.');

    cleanup();
    render(<ProposalList label="Propostas" items={[proposalItem(TALENT, t, TARGETS)]} texts={proposalListTexts('pt-BR')} action={vi.fn()} language="pt-BR" />);
    expect(screen.queryByRole('button', { name: 'Aprovar todas' })).toBeNull();
  });
});

describe('the merge choice searches as the GM types (2026-12-12)', () => {
  const OPTIONS = [
    { id: 'a', label: 'Magia' },
    { id: 'b', label: 'Habilidade heroica' },
    { id: 'c', label: 'Ágil' },
    { id: 'd', label: 'agilidade' },
    { id: 'e', label: 'Item mágico' },
  ];
  const labels = (text: string) => matchingOptions(OPTIONS, text).map((option) => option.label);

  function field(onCancel = vi.fn()) {
    const chosen: (string | null)[] = [];
    render(
      <form>
        <label htmlFor="target">Mesclar em</label>
        <TargetCombobox id="target" name="target" options={OPTIONS} nothing="Nada encontrado." onChoice={(id) => chosen.push(id)} onCancel={onCancel} />
      </form>,
    );
    const input = screen.getByRole('combobox', { name: 'Mesclar em' }) as HTMLInputElement;
    const hidden = () => (document.querySelector('input[type="hidden"][name="target"]') as HTMLInputElement).value;
    const active = () => document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.textContent ?? null;
    return { input, hidden, active, chosen, onCancel };
  }

  it('finds without regard to case or accents, names that start with the text first, then those that hold it; nothing typed finds all', () => {
    expect(searchForm('  ÁGIL ')).toBe('agil');
    expect(labels('')).toEqual(OPTIONS.map((option) => option.label));
    expect(labels('A')).toEqual(['Ágil', 'agilidade', 'Magia', 'Habilidade heroica', 'Item mágico']);
    expect(labels('agi')).toEqual(['Ágil', 'agilidade', 'Magia', 'Item mágico']);
    expect(labels('MÁG')).toEqual(['Magia', 'Item mágico']);
    expect(labels('h')).toEqual(['Habilidade heroica']);
    expect(labels('zz')).toEqual([]);
  });

  it('typing narrows the list; the arrows move through it and Enter chooses, all with the focus in the field', async () => {
    const user = userEvent.setup();
    const { input, hidden, active, chosen } = field();
    await user.click(input);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option')).toHaveLength(5);
    expect(hidden()).toBe('');

    await user.keyboard('agi');
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual(['Ágil', 'agilidade', 'Magia', 'Item mágico']);
    expect(active()).toBe('Ágil');
    await user.keyboard('{ArrowDown}');
    expect(active()).toBe('agilidade');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    // Past the first, the arrows go round to the last.
    expect(active()).toBe('Item mágico');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('agilidade');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(hidden()).toBe('d');
    expect(chosen).toEqual(['d']);

    // Typing again withdraws the choice: only an option counts.
    await user.keyboard('{Backspace}');
    expect(hidden()).toBe('');
    expect(chosen).toEqual(['d', null]);
  });

  it('text that finds nothing says so and chooses nothing; a press on an option chooses it', async () => {
    const user = userEvent.setup();
    const { input, hidden, chosen } = field();
    await user.click(input);
    await user.keyboard('dragão{Enter}');
    expect(screen.getByRole('status').textContent).toBe('Nada encontrado.');
    expect(screen.queryAllByRole('option')).toEqual([]);
    expect(hidden()).toBe('');
    expect(chosen).toEqual([]);

    await user.clear(input);
    expect(screen.getByRole('status').textContent).toBe('');
    await user.click(screen.getByRole('option', { name: 'Habilidade heroica' }));
    expect(hidden()).toBe('b');
    expect(input.value).toBe('Habilidade heroica');
    expect(screen.getByRole('option', { name: 'Habilidade heroica', hidden: true }).getAttribute('aria-selected')).toBe('true');
  });

  it('Esc closes the list first, and only then gives the form up', async () => {
    const user = userEvent.setup();
    const { input, onCancel } = field();
    await user.click(input);
    await user.keyboard('{Escape}');
    expect(input.getAttribute('aria-expanded')).toBe('false');
    expect(onCancel).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('what stands above the proposals: the heading, "Como funciona?" and what they are (clarity pass, 2026-12-12)', () => {
  function Place() {
    const { place } = useGuides();
    return <output>{place === null ? 'none' : `${place.id}:${place.step}`}</output>;
  }

  it('says in plain words what the proposals are and that they can wait, in both languages and on both pages', () => {
    const texts = ptBR.systems.proposals;
    expect(texts.introSystem).toBe(
      'Tipos de registro (como «Talento») e termos (como «PV») que o GMshield encontrou nos arquivos e este sistema ainda não tem. Aprove os que servem à sua mesa; nada deixa de funcionar se ficar para depois.',
    );
    expect(texts.introMaterial).toContain('que o GMshield encontrou neste arquivo e o sistema ainda não tem.');
    const en = translator('en');
    expect(en('systems.proposals.introSystem')).toContain('nothing stops working if you leave it for later.');
    expect(en('systems.proposals.help')).toBe('How does this work?');
  });

  it('"Como funciona?" stands beside the heading, is told apart by it, and starts the ontology guide on this page', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    render(
      <GuideProvider language="pt-BR">
        <ProposalsHeader id="pending" heading="Propostas pendentes" intro={ptBR.systems.proposals.introSystem} help={ptBR.systems.proposals.help} />
        <Place />
      </GuideProvider>,
    );
    const heading = screen.getByRole('heading', { level: 2, name: 'Propostas pendentes' });
    const help = screen.getByRole('button', { name: 'Como funciona?' });
    expect(help.getAttribute('aria-describedby')).toBe(heading.id);
    expect(help.parentElement).toBe(heading.parentElement);
    expect(help.closest('[data-guide="proposals-intro"]')?.textContent).toContain('nada deixa de funcionar se ficar para depois.');
    expect(screen.getByRole('status').textContent).toBe('none');

    // From the keyboard.
    await user.tab();
    expect(document.activeElement).toBe(help);
    await user.keyboard('{Enter}');
    expect(screen.getByRole('status').textContent).toBe('ontology:0');
    localStorage.clear();
  });
});
