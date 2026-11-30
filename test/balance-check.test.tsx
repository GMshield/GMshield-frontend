import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const routerRefresh = vi.fn();
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ refresh: () => routerRefresh(), push: () => undefined, replace: () => undefined, prefetch: () => undefined }),
}));

/** Story 7.6 part A: "Equilíbrio" on an artifact's page, its result in each outcome, its refresh and its pills. */
const { BalanceCheckSection, STUCK_MS } = await import('@/components/artifacts/BalanceCheckSection');
const { shownBalanceCheck, balanceCheckFailure } = await import('@/components/artifacts/balanceCheckView');
const { REFRESH_MS } = await import('@/components/useRefreshWhileMoving');
const { balanceCheckTexts } = await import('@/app/(signed-in)/campaigns/[id]/artifacts/texts');
const { balanceOffered } = await import('@/record-types');
const { translator } = await import('@/messages');
type ShownBalanceCheck = import('@/components/artifacts/BalanceCheckResult').ShownBalanceCheck;
type BalanceCheck = import('@/server/artifacts').BalanceCheck;
type State = { readonly serial: number; readonly done: boolean; readonly error: string | null };

const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';
const ARTIFACT = '0190a0b0-0000-7000-8000-000000000900';
const CHECK = '0190a0b0-0000-7000-8000-000000000a02';
const LONGSWORD = '0190a0b0-0000-7000-8000-000000000700';
const SHIELD = '0190a0b0-0000-7000-8000-000000000701';
const t = translator('pt-BR');
const en = translator('en');

function record(number: number, recordId: string, name: string) {
  return {
    number,
    recordId,
    recordType: 'item',
    name,
    reference: {
      number,
      kind: 'record',
      materialName: 'Livro do Mestre.pdf',
      sectionPath: ['Itens Mágicos'],
      page: 150 + number,
      passageIds: ['0190a0b0-0000-7000-8000-000000000800'],
      removed: false,
      tier: 'system',
      recordId,
      recordType: 'item',
      name,
      fields: [{ name: 'Bônus', value: '+1' }],
    },
  } as unknown as BalanceCheck['records'][number];
}

const VERDICT: BalanceCheck = {
  id: CHECK,
  state: 'done',
  version: 1,
  outcome: 'verdict',
  level: 'incomum',
  records: [record(1, LONGSWORD, 'Espada Longa +1'), record(2, SHIELD, 'Escudo +1'), record(3, '0190a0b0-0000-7000-8000-000000000702', 'Botas Élficas')],
  values: [
    { name: 'Bônus de ataque', verdict: 'above', explanation: 'Os itens incomuns em escopo dão +1; esta dá +3.' },
    { name: 'Raridade', verdict: 'within', explanation: 'Incomum, como os outros.' },
    { name: 'Custo', verdict: 'below', explanation: 'Mais barata que todos.' },
  ],
};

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

function shown(check: BalanceCheck | null, currentVersion = 1, translate = t): ShownBalanceCheck | null {
  return shownBalanceCheck(check, currentVersion, CAMPAIGN, [], translate);
}

function section(check: ShownBalanceCheck | null, start = answered(true), translate = t) {
  return render(
    <BalanceCheckSection campaignId={CAMPAIGN} artifactId={ARTIFACT} check={check} texts={balanceCheckTexts(translate)} startAction={start} />,
  );
}

describe('"Equilíbrio" (Story 7.6 part A)', () => {
  it('is offered for items, spells, creatures and approved types only', () => {
    for (const key of ['item', 'spell', 'creature', 'talento']) {
      expect(balanceOffered(key)).toBe(true);
    }
    for (const key of ['rule', 'note', 'encounter', 'dungeon', 'character_sheet']) {
      expect(balanceOffered(key)).toBe(false);
    }
  });

  it('"Verificar equilíbrio" sends the campaign and the artifact through its action', async () => {
    const start = answered(true);
    section(null, start);
    const region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain(t('artifacts.balanceCheck.intro'));

    await userEvent.setup().click(within(region).getByRole('button', { name: 'Verificar equilíbrio' }));

    await waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    const sent = start.mock.calls[0]![1];
    expect(sent.get('campaignId')).toBe(CAMPAIGN);
    expect(sent.get('artifactId')).toBe(ARTIFACT);
  });

  it('a refused start shows its text as an alert in the section', async () => {
    section(null, answered(false, t('artifacts.balanceCheck.notOffered')));
    await userEvent.setup().click(screen.getByRole('button', { name: 'Verificar equilíbrio' }));
    expect((await screen.findByRole('alert')).textContent).toBe('A verificação de equilíbrio não é oferecida para este tipo de registro.');
  });

  it('a verdict names the level, one line per value in words, then the records it was compared with and their references', () => {
    section(shown(VERDICT));
    const region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain('Nível: incomum');
    const values = within(region).getByRole('list', { name: 'Valores comparados' });
    expect(within(values).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'acima Bônus de ataque: Os itens incomuns em escopo dão +1; esta dá +3.',
      'dentro Raridade: Incomum, como os outros.',
      'abaixo Custo: Mais barata que todos.',
    ]);
    expect(region.textContent).toContain('Comparado com');
    for (const name of ['Espada Longa +1', 'Escudo +1', 'Botas Élficas']) {
      expect(region.textContent).toContain(name);
    }
    expect(region.textContent).toContain('Livro do Mestre.pdf');
    expect(region.textContent).not.toContain(t('artifacts.balanceCheck.tooFew'));
    expect(screen.getAllByRole('button', { name: 'Verificar de novo' })).toHaveLength(1);
  });

  it('too few names the records found with no verdict; no level says the sources give none', () => {
    const { unmount } = section(shown({ ...VERDICT, outcome: 'too_few', records: VERDICT.records.slice(0, 2), values: [] }));
    let region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain('Há menos de três registros do mesmo nível em escopo, então não há veredito.');
    expect(region.textContent).toContain('Espada Longa +1');
    expect(region.textContent).toContain('Escudo +1');
    // The level the sources give is named, before the sentence, as a verdict names it.
    expect(region.textContent).toContain('Nível: incomum');
    expect(region.textContent!.indexOf('Nível: incomum')).toBeLessThan(region.textContent!.indexOf('Há menos de três'));
    expect(within(region).queryByRole('list', { name: 'Valores comparados' })).toBeNull();
    unmount();

    section(shown({ id: CHECK, state: 'done', version: 1, outcome: 'no_level', records: [], values: [] }));
    region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain('As fontes em escopo não dão um nível ou patamar para este conteúdo.');
    expect(region.textContent).not.toContain('Comparado com');
  });

  it('a verdict with no value the records also have says so, with the level and the records', () => {
    section(shown({ ...VERDICT, values: [] }));
    const region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain('Nível: incomum');
    expect(region.textContent).toContain('Nenhum valor deste conteúdo aparece nos registros comparados.');
    expect(within(region).queryByRole('list', { name: 'Valores comparados' })).toBeNull();
    expect(region.textContent).toContain('Espada Longa +1');
  });

  it('a verdict with values does not say none appears', () => {
    section(shown(VERDICT));
    expect(screen.getByRole('region', { name: 'Equilíbrio' }).textContent).not.toContain(t('artifacts.balanceCheck.noValues'));
  });

  it('pending reads the page again every 5 s and offers "Verificar de novo" only after 90 s; once done it stops', () => {
    vi.useFakeTimers();
    const { rerender } = section(shown({ id: CHECK, state: 'pending', version: 1, records: [], values: [] }));
    expect(screen.getByRole('status').textContent).toBe('Comparando com o conteúdo do mesmo nível…');
    expect(screen.queryByRole('button')).toBeNull();
    act(() => vi.advanceTimersByTime(REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(1);
    act(() => vi.advanceTimersByTime(STUCK_MS - REFRESH_MS));
    // A check no worker takes stays pending: after 90 s it can be started again.
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
    const refreshed = routerRefresh.mock.calls.length;

    rerender(<BalanceCheckSection campaignId={CAMPAIGN} artifactId={ARTIFACT} check={shown(VERDICT)} texts={balanceCheckTexts(t)} startAction={answered(true)} />);
    act(() => vi.advanceTimersByTime(3 * REFRESH_MS));
    expect(routerRefresh).toHaveBeenCalledTimes(refreshed);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a failure is a plain sentence by its code, and an older version is named', () => {
    section(shown({ id: CHECK, state: 'failed', code: 'model.unavailable', version: 2, records: [], values: [] }, 3));
    const region = screen.getByRole('region', { name: 'Equilíbrio' });
    expect(region.textContent).toContain('O serviço de IA está indisponível agora. Verifique de novo em instantes.');
    expect(region.textContent).toContain('Verificado na versão 2. O conteúdo mudou desde então.');
    expect(region.textContent).not.toContain('model.unavailable');
    expect(screen.getByRole('button', { name: 'Verificar de novo' })).toBeTruthy();
    expect(balanceCheckFailure('model.refused', t)).toBe('O provedor de IA recusou esta verificação.');
    expect(balanceCheckFailure('model.truncated', t)).toBe('A verificação ficou longa demais e não terminou.');
    expect(balanceCheckFailure(undefined, t)).toBe('A verificação não terminou.');
  });

  it('reads in English too', () => {
    section(shown(VERDICT, 2, en), answered(true), en);
    const region = screen.getByRole('region', { name: 'Balance' });
    expect(region.textContent).toContain('Level: incomum');
    expect(region.textContent).toContain('above Bônus de ataque');
    expect(region.textContent).toContain('within Raridade');
    expect(region.textContent).toContain('Compared with');
    expect(region.textContent).toContain('Checked on version 1. The content has changed since.');
    expect(screen.getByRole('button', { name: 'Check again' })).toBeTruthy();
  });
});
