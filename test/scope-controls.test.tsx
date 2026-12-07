import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { InfoTip } from '@/components/InfoTip';
import type { Scope, ScopeMaterial } from '@/components/scope';
import { changesBetween, scopeSentence, scopeSummary, tierCounts } from '@/components/scope';
import { MATERIALS_PER_PAGE, ScopeControls, type ScopeFormState } from '@/components/ScopeControls';
import { ScopePopover } from '@/components/ScopePopover';
import { Switch } from '@/components/Switch';
import { translator } from '@/messages';

import { installDialogStandIn } from './support/dialog';

const ptBR = (await import('@/messages/pt-BR.json')).default;
const en = (await import('@/messages/en.json')).default;

const CAMPAIGN = '0190a0b0-0000-7000-8000-000000000002';
const NOTES = '0190a0b0-0000-7000-8000-000000000052';
const BOOK = '0190a0b0-0000-7000-8000-000000000003';
const BESTIARY = '0190a0b0-0000-7000-8000-000000000051';
const ATLAS = '0190a0b0-0000-7000-8000-000000000057';
const IN_THURSDAY = { kind: 'campaign' as const, name: 'Mesa de quinta' };
const IN_DND = { kind: 'system' as const, name: 'D&D' };
const SCOPE: Scope = {
  version: 4,
  campaignTier: true,
  systemTier: true,
  otherTier: false,
  modelKnowledge: false,
  materials: [
    { id: NOTES, name: 'Notas da sessão 12.md', tier: 'campaign', on: true, addedAt: '2026-12-01T10:00:00Z', place: IN_THURSDAY },
    { id: BOOK, name: 'Livro do Jogador.pdf', tier: 'system', on: true, addedAt: '2026-11-20T10:00:00Z', place: IN_DND },
    { id: BESTIARY, name: 'Bestiário.pdf', tier: 'system', on: false, addedAt: '2026-11-18T10:00:00Z', place: IN_DND },
    { id: ATLAS, name: 'Atlas de outra mesa.pdf', tier: 'other', on: true, addedAt: '2026-11-02T10:00:00Z', place: { kind: 'campaign', name: 'Outra mesa' } },
  ],
};
const T = ptBR.campaigns.scope;

type Action = (previous: ScopeFormState, form: FormData) => Promise<ScopeFormState>;

beforeAll(installDialogStandIn);

/**
 * The answers still held when a test ends. React entangles every async action of a transition, so one left pending
 * would keep the next test's saves pending too: each is answered (as it was) after the test.
 */
let held: (() => void)[] = [];

afterEach(async () => {
  await act(async () => {
    for (const release of held) {
      release();
    }
  });
  held = [];
  cleanup();
});

/** An action whose answer the test gives when it chooses, with each form it was posted. */
function heldAction() {
  const forms: FormData[] = [];
  let release: (answer: (previous: ScopeFormState) => ScopeFormState) => void = () => undefined;
  const action = vi.fn<Action>(
    (previous, form) =>
      new Promise((resolve) => {
        forms.push(form);
        release = (answer) => resolve(answer(previous));
        held.push(() => resolve(previous));
      }),
  );
  return { action, forms, answer: (answer: (previous: ScopeFormState) => ScopeFormState) => act(async () => release(answer)) };
}

function saved(scope: Scope) {
  return (): ScopeFormState => ({ scope, error: null, saved: true });
}

/** `count` materials of one tier, newest first, named "Livro 1.pdf" and on. */
function many(count: number, tier: ScopeMaterial['tier'] = 'system', on = true): ScopeMaterial[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `0190a0b0-0000-7000-8000-${String(100 + i).padStart(12, '0')}`,
    name: `Livro ${i + 1}.pdf`,
    tier,
    on,
    addedAt: '2026-12-01T10:00:00Z',
    place: IN_DND,
  }));
}

const switchState = (name: string) => screen.getByRole('switch', { name }).getAttribute('aria-checked');
const switchNames = () => screen.queryAllByRole('switch').map((element) => element.getAttribute('aria-label'));
const saveButton = () => screen.getByRole('button', { name: T.save });
/** The bar's polite line ("3 alterações não salvas", "Escopo salvo…"), which also describes "Salvar". */
const status = () => document.getElementById(saveButton().getAttribute('aria-describedby')!)!.textContent;
const sectionOf = (tier: string) => document.querySelector<HTMLElement>(`[data-tier="${tier}"]`)!;

describe('a switch (Story 3.6)', () => {
  it('is a switch with its name, its state spoken in words, and a press that turns it', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    const { rerender } = render(<Switch label="Campanha" checked={false} states={{ on: 'ligado', off: 'desligado' }} onChange={onChange} />);
    const element = screen.getByRole('switch', { name: 'Campanha' });
    expect(element.getAttribute('aria-checked')).toBe('false');
    // A screen reader hears its name, then "desligado" (its description), shown beside the track too.
    expect(element.getAttribute('aria-describedby')).toBeTruthy();
    expect(document.getElementById(element.getAttribute('aria-describedby')!)?.textContent).toBe('desligado');
    await user.click(element);
    expect(onChange).toHaveBeenCalledWith(true);
    rerender(<Switch label="Campanha" checked states={{ on: 'ligado', off: 'desligado' }} onChange={onChange} />);
    expect(element.getAttribute('aria-checked')).toBe('true');
    expect(within(element).getByText('ligado')).toBeTruthy();
    // Its name does not change with its state.
    expect(screen.getByRole('switch', { name: 'Campanha' })).toBe(element);
  });

  it('disabled, it keeps its focus, says so and ignores a press; a reason is read after its state', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <>
        <Switch label="Conhecimento do modelo" checked={false} states={{ on: 'ligado', off: 'desligado' }} onChange={onChange} disabled describedBy="why" />
        <p id="why">Indisponível agora</p>
      </>,
    );
    const element = screen.getByRole('switch', { name: 'Conhecimento do modelo' });
    expect(element.getAttribute('aria-disabled')).toBe('true');
    expect(element.hasAttribute('disabled')).toBe(false);
    const [state, why] = element.getAttribute('aria-describedby')!.split(' ');
    expect(document.getElementById(state!)?.textContent).toBe('desligado');
    expect(why).toBe('why');
    await user.click(element);
    expect(onChange).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(element);
  });
});

describe('an info tooltip (scope panel, 2026-12-07)', () => {
  it('is the button\'s description, shown on hover and on focus, hidden by Esc and when the pointer and focus leave', async () => {
    const user = userEvent.setup();
    const outerEsc = vi.fn();
    render(
      <section
        aria-label="diálogo"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            outerEsc();
          }
        }}
      >
        <InfoTip label="Sobre: Conhecimento do modelo" text={T.modelTip} />
        <button type="button">depois</button>
      </section>,
    );
    const button = screen.getByRole('button', { name: 'Sobre: Conhecimento do modelo' });
    const tip = screen.getByRole('tooltip', { hidden: true });
    expect(button.getAttribute('aria-describedby')).toBe(tip.id);
    expect(tip.textContent).toBe(T.modelTip);
    expect(tip.hidden).toBe(true);
    // Hover.
    await user.hover(button);
    expect(tip.hidden).toBe(false);
    await user.unhover(button);
    expect(tip.hidden).toBe(true);
    // Focus; Esc hides it and goes no further.
    await user.tab();
    expect(document.activeElement).toBe(button);
    expect(tip.hidden).toBe(false);
    await user.keyboard('{Escape}');
    expect(tip.hidden).toBe(true);
    expect(outerEsc).not.toHaveBeenCalled();
    // Hidden, Esc goes on to the dialog around it.
    await user.keyboard('{Escape}');
    expect(outerEsc).toHaveBeenCalledTimes(1);
    // A press shows it again (a touch screen has no hover); leaving with the pointer and the focus hides it.
    await user.click(button);
    expect(tip.hidden).toBe(false);
    await user.tab();
    await user.unhover(button);
    expect(tip.hidden).toBe(true);
  });

  it('acceptance: the model-knowledge info explains, on hover or focus, that answers may include text without sources under the model label', async () => {
    const user = userEvent.setup();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="en" action={vi.fn<Action>()} />);
    const info = screen.getByRole('button', { name: 'About: Model knowledge' });
    const tip = document.getElementById(info.getAttribute('aria-describedby')!)!;
    expect(tip.getAttribute('role')).toBe('tooltip');
    expect(tip.textContent).toBe('Answers may then include text without sources, marked with the model label.');
    await user.hover(info);
    expect(tip.hidden).toBe(false);
    await user.unhover(info);
    expect(tip.hidden).toBe(true);
    act(() => info.focus());
    await waitFor(() => expect(tip.hidden).toBe(false));
  });
});

describe('the scope panel (Story 3.6, redesigned 2026-12-07)', () => {
  it('matrix row "Default": a section per tier with its switch, info, description and count, the materials of each tier that is on, and model knowledge with its label', () => {
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={vi.fn<Action>()} />);
    expect(switchNames()).toEqual([T.campaign, 'Notas da sessão 12.md', T.system, 'Livro do Jogador.pdf', 'Bestiário.pdf', T.other, T.modelKnowledge]);
    expect(switchState(T.campaign)).toBe('true');
    expect(switchState(T.other)).toBe('false');
    expect(switchState('Bestiário.pdf')).toBe('false');
    for (const tier of ['campaign', 'system', 'other'] as const) {
      const section = sectionOf(tier);
      expect(within(section).getByText(T[`${tier}Info`])).toBeTruthy();
      expect(within(section).getByRole('button', { name: `Sobre: ${T[tier]}` })).toBeTruthy();
    }
    expect(within(sectionOf('system')).getByText('1 de 2 ligado')).toBeTruthy();
    expect(within(sectionOf('campaign')).getByText('1 de 1 ligado')).toBeTruthy();
    // Matrix row "Tier off": its materials are not listed, and the section says it is not used.
    expect(screen.queryByText('Atlas de outra mesa.pdf')).toBeNull();
    expect(within(sectionOf('other')).getByText(T.tierOff)).toBeTruthy();
    // Model knowledge: what it does, and the label its text carries.
    expect(screen.getByText(T.modelInfo)).toBeTruthy();
    expect(screen.getByText(T.modelExample)).toBeTruthy();
    // The summary sentence says what the next answer will use.
    expect(screen.getByTestId('scope-sentence').textContent).toBe(
      `A próxima resposta vai procurar em Campanha (1 de 1 material) e Sistema (1 de 2 materiais). ${T.sentenceModelOff}`,
    );
    // Nothing unsaved: "Salvar" waits, and no line shows.
    expect(saveButton().getAttribute('aria-disabled')).toBe('true');
    expect(status()).toBe('');
  });

  it('matrix row "Duplicate names": each row shows its date added and its place, read as the switch\'s description', () => {
    const twin = { ...SCOPE.materials[1]!, id: '0190a0b0-0000-7000-8000-000000000099', addedAt: '2026-12-03T10:00:00Z', place: IN_THURSDAY };
    render(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, materials: [...SCOPE.materials, twin] }} language="pt-BR" action={vi.fn<Action>()} />);
    const twins = screen.getAllByRole('switch', { name: 'Livro do Jogador.pdf' });
    expect(twins).toHaveLength(2);
    const described = twins.map((element) =>
      element
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent)
        .join(' | '),
    );
    expect(described).toEqual(['ligado | Adicionado em 20 de nov. de 2026 · Sistema D&D', 'ligado | Adicionado em 3 de dez. de 2026 · Campanha Mesa de quinta']);
  });

  it('matrix row "Unsaved draft": presses change a draft only; Save sends the full settings once, on the version read, then says when it applies', async () => {
    const user = userEvent.setup();
    const { action, forms, answer } = heldAction();
    const { container } = render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(screen.getByRole('switch', { name: T.other }));
    await user.click(screen.getByRole('switch', { name: T.modelKnowledge }));
    expect(action).not.toHaveBeenCalled();
    expect(switchState('Livro do Jogador.pdf')).toBe('false');
    expect(status()).toBe('3 alterações não salvas');
    // The draft's sentence and counts follow it.
    expect(within(sectionOf('system')).getByText('0 de 2 ligados')).toBeTruthy();
    expect(screen.getByTestId('scope-sentence').textContent).toContain(T.sentenceModelOn);
    expect(saveButton().getAttribute('aria-disabled')).toBeNull();

    await user.click(saveButton());
    expect(action).toHaveBeenCalledTimes(1);
    const form = forms[0]!;
    expect(Object.fromEntries([...form.entries()].filter(([key]) => key !== 'materialsOff'))).toEqual({
      campaign: CAMPAIGN,
      version: '4',
      campaignTier: 'true',
      systemTier: 'true',
      otherTier: 'true',
      modelKnowledge: 'true',
    });
    expect(form.getAll('materialsOff')).toEqual([BOOK, BESTIARY]);
    // While it is saved every switch waits, and a press changes nothing.
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    for (const element of screen.getAllByRole('switch')) {
      expect(element.getAttribute('aria-disabled')).toBe('true');
    }
    await user.click(screen.getByRole('switch', { name: 'Notas da sessão 12.md' }));
    expect(switchState('Notas da sessão 12.md')).toBe('true');

    const stored = { ...SCOPE, version: 5, otherTier: true, modelKnowledge: true, materials: SCOPE.materials.map((m) => (m.id === BOOK ? { ...m, on: false } : m)) };
    await answer(saved(stored));
    expect(status()).toBe(T.saved);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(switchState('Livro do Jogador.pdf')).toBe('false');
    expect(saveButton().getAttribute('aria-disabled')).toBe('true');
    // The next save names the version the save answered.
    await user.click(screen.getByRole('switch', { name: T.campaign }));
    expect(status()).toBe('1 alteração não salva');
    await user.click(saveButton());
    expect(forms[1]!.get('version')).toBe('5');
    expect(forms[1]!.get('campaignTier')).toBe('false');
  });

  it('a change undone counts nothing, and "Descartar alterações" (the scope tab) brings back what is stored', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    expect(screen.queryByRole('button', { name: T.discard })).toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    expect(status()).toBe('');
    await user.click(screen.getByRole('switch', { name: T.system }));
    await user.click(screen.getByRole('button', { name: T.discard }));
    expect(switchState(T.system)).toBe('true');
    expect(status()).toBe('');
    expect(action).not.toHaveBeenCalled();
  });

  it('matrix row "Bulk on/off": "Desligar todos" turns a tier\'s 37 materials off in the draft, "0 de 37 ligados", one save', async () => {
    const user = userEvent.setup();
    const { action, forms } = heldAction();
    const materials = many(37);
    render(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, materials }} language="pt-BR" action={action} />);
    const system = sectionOf('system');
    expect(within(system).getByText('37 de 37 ligados')).toBeTruthy();
    expect(within(system).getByRole('button', { name: T.allOn }).getAttribute('aria-disabled')).toBe('true');
    await user.click(within(system).getByRole('button', { name: T.allOff }));
    expect(within(system).getByText('0 de 37 ligados')).toBeTruthy();
    expect(status()).toBe('37 alterações não salvas');
    expect(within(system).getByRole('button', { name: T.allOff }).getAttribute('aria-disabled')).toBe('true');
    expect(action).not.toHaveBeenCalled();
    await user.click(saveButton());
    expect(action).toHaveBeenCalledTimes(1);
    expect(forms[0]!.getAll('materialsOff')).toEqual(materials.map((m) => m.id));
    // While it is saved, the bulk actions wait too.
    await user.click(within(system).getByRole('button', { name: T.allOn }));
    expect(within(system).getByText('0 de 37 ligados')).toBeTruthy();
  });

  it('matrix row "Search": a tier\'s filter keeps the matching names (case and accents aside), starts from page 1, and bulk acts on what it found', async () => {
    const user = userEvent.setup();
    const [base] = many(1);
    const materials = [
      ...many(14),
      { ...base!, id: '0190a0b0-0000-7000-8000-000000000200', name: 'SRD_CC_v5.2.1.pdf' },
      { ...base!, id: '0190a0b0-0000-7000-8000-000000000201', name: 'srd-extra.pdf' },
      { ...base!, id: '0190a0b0-0000-7000-8000-000000000202', name: 'Bestiário.pdf' },
    ];
    render(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, materials }} language="pt-BR" action={vi.fn<Action>()} />);
    const system = sectionOf('system');
    const pager = within(system).getByRole('navigation', { name: 'Páginas dos materiais: Sistema' });
    await user.click(within(pager).getByRole('button', { name: 'Próxima' }));
    expect(within(system).getByText('11–17 de 17')).toBeTruthy();
    const filter = within(system).getByRole('searchbox', { name: 'Procurar um material: Sistema' });
    await user.type(filter, 'SRD');
    const list = () => within(within(system).getByRole('list', { name: 'Materiais: Sistema' })).getAllByRole('switch').map((e) => e.getAttribute('aria-label'));
    expect(list()).toEqual(['SRD_CC_v5.2.1.pdf', 'srd-extra.pdf']);
    // Back to the first page; a list of one page has no compact pager.
    expect(within(system).queryByRole('navigation')).toBeNull();
    await user.click(within(system).getByRole('button', { name: 'Desligar os 2 encontrados' }));
    expect(switchState('SRD_CC_v5.2.1.pdf')).toBe('false');
    expect(within(system).getByText('15 de 17 ligados')).toBeTruthy();
    await user.clear(filter);
    await user.type(filter, 'bestiario');
    expect(list()).toEqual(['Bestiário.pdf']);
    await user.clear(filter);
    await user.type(filter, 'nada disso');
    expect(within(system).getByText('Nenhum material corresponde a «nada disso».')).toBeTruthy();
    expect(within(system).queryByRole('button', { name: /Ligar|Desligar/ })).toBeNull();
    // Enter in the field submits nothing.
    await user.type(filter, '{Enter}');
    expect(status()).toBe('2 alterações não salvas');
  });

  it('matrix row "Tier off": turning a tier off hides its materials and says it is not used; on again lists them', async () => {
    const user = userEvent.setup();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={vi.fn<Action>()} />);
    await user.click(screen.getByRole('switch', { name: T.system }));
    expect(switchNames()).toEqual([T.campaign, 'Notas da sessão 12.md', T.system, T.other, T.modelKnowledge]);
    expect(within(sectionOf('system')).getByText(T.tierOff)).toBeTruthy();
    expect(screen.getByTestId('scope-sentence').textContent).toBe(`A próxima resposta vai procurar em Campanha (1 de 1 material). ${T.sentenceModelOff}`);
    await user.click(screen.getByRole('switch', { name: T.other }));
    expect(screen.getByRole('switch', { name: 'Atlas de outra mesa.pdf' })).toBeTruthy();
  });

  it('matrix row "Nothing on": every tier and model knowledge off warns that answers will find nothing', async () => {
    const user = userEvent.setup();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={vi.fn<Action>()} />);
    await user.click(screen.getByRole('switch', { name: T.campaign }));
    await user.click(screen.getByRole('switch', { name: T.system }));
    const sentence = screen.getByTestId('scope-sentence');
    expect(sentence.textContent).toBe(T.nothing);
    expect(sentence.getAttribute('data-nothing')).toBe('true');
    await user.click(screen.getByRole('switch', { name: T.modelKnowledge }));
    expect(sentence.textContent).toBe(`${T.sentenceNoTier} ${T.sentenceModelOn}`);
    expect(sentence.getAttribute('data-nothing')).toBeNull();
  });

  it('matrix row "Stale save": the current settings show with the danger line, and the draft goes', async () => {
    const user = userEvent.setup();
    const { action, answer } = heldAction();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(saveButton());
    const now = { ...SCOPE, version: 7, otherTier: true };
    await answer(() => ({ scope: now, error: T.stale, saved: false }));
    expect(screen.getByRole('alert').textContent).toBe(T.stale);
    expect(switchState('Livro do Jogador.pdf')).toBe('true');
    expect(switchState(T.other)).toBe('true');
    expect(screen.getByText('Atlas de outra mesa.pdf')).toBeTruthy();
    expect(status()).toBe('');
  });

  it('matrix row "Bulk on/off", refusal: the reason shows in the bar and the draft is kept to save again', async () => {
    const user = userEvent.setup();
    const { action, forms, answer } = heldAction();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(within(sectionOf('system')).getByRole('button', { name: T.allOff }));
    await user.click(saveButton());
    const text = ptBR.errors.codes.scope.material_unknown;
    await answer((previous) => ({ ...previous, error: text, saved: false }));
    expect(screen.getByRole('alert').textContent).toBe(text);
    expect(switchState('Livro do Jogador.pdf')).toBe('false');
    expect(status()).toBe('1 alteração não salva');
    await user.click(saveButton());
    expect(forms[1]!.get('version')).toBe('4');
    expect(forms[1]!.getAll('materialsOff')).toEqual([BOOK, BESTIARY]);
  });

  it('prefers settings the page read since its last answer: a newer `scope` shows, and the next save names its version', async () => {
    const user = userEvent.setup();
    const { action, forms, answer } = heldAction();
    const { rerender } = render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(saveButton());
    await answer(saved({ ...SCOPE, version: 5 }));
    rerender(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, version: 6, otherTier: true }} language="pt-BR" action={action} />);
    expect(switchState(T.other)).toBe('true');
    // The draft that save took is not "changed elsewhere".
    expect(screen.queryByRole('alert')).toBeNull();
    await user.click(screen.getByRole('switch', { name: 'Notas da sessão 12.md' }));
    await user.click(saveButton());
    expect(forms[1]!.get('version')).toBe('6');
  });

  it('acceptance: 200 materials in one tier are paged ten at a time, with a compact pager that turns pages here', async () => {
    const user = userEvent.setup();
    const materials = many(200);
    render(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, materials }} language="pt-BR" action={vi.fn<Action>()} />);
    expect(MATERIALS_PER_PAGE).toBe(10);
    const list = () => within(screen.getByRole('list', { name: 'Materiais: Sistema' })).getAllByRole('switch').map((e) => e.getAttribute('aria-label'));
    expect(list()).toEqual(materials.slice(0, 10).map((m) => m.name));
    // The campaign tier, on and empty, says so in one line.
    expect(screen.getByText(T.noMaterials)).toBeTruthy();
    const pager = screen.getByRole('navigation', { name: 'Páginas dos materiais: Sistema' });
    expect(within(pager).queryAllByRole('link')).toEqual([]);
    expect(screen.getByText('1–10 de 200')).toBeTruthy();
    const next = within(pager).getByRole('button', { name: 'Próxima' });
    await user.click(next);
    expect(list()).toEqual(materials.slice(10, 20).map((m) => m.name));
    expect(document.activeElement).toBe(next);
    // The dialog's body is the panel's one scroll area; nothing inside it scrolls on its own.
    const css = readFileSync(join(process.cwd(), 'src/components/ScopeControls.module.css'), 'utf8');
    expect(css.match(/overflow(-y)?: (auto|scroll);/g)).toHaveLength(1);
    expect(css).toMatch(/^\.inDialog \.body \{[^}]*overflow-y: auto;/m);
  });

  it('"Salvar" with nothing changed sends nothing', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>();
    render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(saveButton());
    expect(action).not.toHaveBeenCalled();
  });

  it('a draft holds changes over what is stored: a re-read with materials added or deleted shows the new ones and never sends a deleted id', async () => {
    const user = userEvent.setup();
    const { action, forms } = heldAction();
    const { rerender } = render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={action} />);
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(screen.getByRole('switch', { name: 'Notas da sessão 12.md' }));
    const added = { ...many(1)[0]!, name: 'Novo.pdf' };
    // The same version, read again after an upload and a deletion.
    rerender(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, materials: [...SCOPE.materials.filter((m) => m.id !== BOOK), added] }} language="pt-BR" action={action} />);
    expect(switchState('Novo.pdf')).toBe('true');
    expect(switchState('Notas da sessão 12.md')).toBe('false');
    expect(status()).toBe('1 alteração não salva');
    await user.click(saveButton());
    expect(forms[0]!.getAll('materialsOff')).toEqual([NOTES, BESTIARY]);
  });

  it('a draft a newer read made obsolete goes with the stale line; the next change clears it', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ScopeControls campaignId={CAMPAIGN} scope={SCOPE} language="pt-BR" action={vi.fn<Action>()} />);
    await user.click(screen.getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    rerender(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, version: 5 }} language="pt-BR" action={vi.fn<Action>()} />);
    expect(screen.getByRole('alert').textContent).toBe(T.stale);
    expect(switchState('Livro do Jogador.pdf')).toBe('true');
    expect(status()).toBe('');
    await user.click(screen.getByRole('switch', { name: 'Bestiário.pdf' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('speaks English too', async () => {
    const user = userEvent.setup();
    render(<ScopeControls campaignId={CAMPAIGN} scope={{ ...SCOPE, modelKnowledge: true }} language="en" action={vi.fn<Action>()} />);
    expect(screen.getByTestId('scope-sentence').textContent).toBe(
      'The next answer will search Campaign (1 of 1 material) and System (1 of 2 materials). Model knowledge is on: it may add text without sources, under its label.',
    );
    await user.click(screen.getByRole('switch', { name: en.campaigns.scope.modelKnowledge }));
    expect(document.getElementById(screen.getByRole('button', { name: 'Save' }).getAttribute('aria-describedby')!)!.textContent).toBe('1 unsaved change');
  });
});

describe('the scope helpers', () => {
  it('count each tier, count the changes of a draft, and name the tiers that are on in the summary, in both languages', () => {
    expect(tierCounts(SCOPE).map(({ tier, enabled, on, total }) => [tier, enabled, on, total])).toEqual([
      ['campaign', true, 1, 1],
      ['system', true, 1, 2],
      ['other', false, 1, 1],
    ]);
    expect(changesBetween(SCOPE, SCOPE)).toBe(0);
    expect(changesBetween(SCOPE, { ...SCOPE, otherTier: true, modelKnowledge: true, materials: SCOPE.materials.map((m) => ({ ...m, on: false })) })).toBe(5);
    const pt = translator('pt-BR');
    expect(scopeSentence({ ...SCOPE, campaignTier: false, systemTier: false }, pt, 'pt-BR')).toEqual({ text: T.nothing, nothing: true });
    const english = translator('en');
    expect(scopeSummary(SCOPE, pt)).toBe('Campanha + Sistema · conhecimento do modelo desligado');
    expect(scopeSummary(SCOPE, english)).toBe('Campaign + System · model knowledge off');
    expect(scopeSummary({ ...SCOPE, campaignTier: false, systemTier: false }, pt)).toBe('Nenhuma fonte · conhecimento do modelo desligado');
    expect(scopeSummary({ ...SCOPE, campaignTier: false, systemTier: false }, english)).toBe('No sources · model knowledge off');
    expect(scopeSummary({ ...SCOPE, otherTier: true, modelKnowledge: true }, pt)).toBe('Campanha + Sistema + Outros · conhecimento do modelo ligado');
  });
});

describe('the scope summary and its dialog (Story 3.6; a modal from 2026-12-07)', () => {
  function popover(action: Action = vi.fn<Action>()) {
    return render(
      <>
        <p>fora</p>
        <ScopePopover
          summary={scopeSummary(SCOPE, translator('pt-BR'))}
          label={ptBR.shell.scope.label}
          panel={ptBR.shell.scope.panel}
          close={T.closeDialog}
          campaignId={CAMPAIGN}
          scope={SCOPE}
          language="pt-BR"
          action={action}
        />
      </>,
    );
  }

  const dialog = () => document.querySelector('dialog')!;

  it('acceptance: the summary opens a modal with focus inside; Tab stays in it; Esc closes it and gives focus back to the summary', async () => {
    const user = userEvent.setup();
    popover();
    const summary = screen.getByRole('button', { name: 'Escopo: Campanha + Sistema · conhecimento do modelo desligado' });
    expect(summary.getAttribute('aria-haspopup')).toBe('dialog');
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(dialog().open).toBe(false);
    await user.click(summary);
    expect(dialog().open).toBe(true);
    expect(summary.getAttribute('aria-expanded')).toBe('true');
    expect(summary.getAttribute('aria-controls')).toBe(dialog().id);
    expect(document.activeElement).toBe(within(dialog()).getByRole('switch', { name: T.campaign }));
    // Shift+Tab from the first control goes round to the last ("Salvar"), never out of the dialog.
    act(() => within(dialog()).getByRole('button', { name: T.closeDialog }).focus());
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: T.save }));
    await user.tab();
    expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: T.closeDialog }));
    await user.keyboard('{Escape}');
    expect(dialog().open).toBe(false);
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(summary);
  });

  it('matrix row "Unsaved draft": Esc with unsaved changes asks once; Esc again discards them and sends nothing', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>();
    popover(action);
    const summary = screen.getByRole('button', { name: /Campanha \+ Sistema/ });
    await user.click(summary);
    for (const name of ['Livro do Jogador.pdf', 'Bestiário.pdf', 'Notas da sessão 12.md']) {
      await user.click(within(dialog()).getByRole('switch', { name }));
    }
    expect(status()).toBe('3 alterações não salvas');
    await user.keyboard('{Escape}');
    expect(dialog().open).toBe(true);
    expect(within(dialog()).getByRole('alert').textContent).toBe('Descartar 3 alterações não salvas? «Descartar e fechar» as descarta.');
    await waitFor(() => expect(document.activeElement).toBe(within(dialog()).getByRole('button', { name: T.keepEditing })));
    await user.keyboard('{Escape}');
    expect(dialog().open).toBe(false);
    expect(document.activeElement).toBe(summary);
    expect(action).not.toHaveBeenCalled();
    // Opened again, the stored settings show, with nothing unsaved.
    await user.click(summary);
    expect(within(dialog()).getByRole('switch', { name: 'Livro do Jogador.pdf' }).getAttribute('aria-checked')).toBe('true');
    expect(status()).toBe('');
  });

  it('"Continuar editando" keeps the draft; "Cancelar" discards it and closes at once', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>();
    popover(action);
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    expect(within(dialog()).getByRole('button', { name: T.close })).toBeTruthy();
    await user.click(within(dialog()).getByRole('switch', { name: T.other }));
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    await user.click(within(dialog()).getByRole('button', { name: T.keepEditing }));
    expect(dialog().open).toBe(true);
    expect(within(dialog()).getByRole('switch', { name: T.other }).getAttribute('aria-checked')).toBe('true');
    await user.click(within(dialog()).getByRole('button', { name: T.cancel }));
    expect(dialog().open).toBe(false);
    expect(action).not.toHaveBeenCalled();
  });

  it('closed while a save runs, it keeps the draft and shows that save\'s refusal once opened again', async () => {
    const user = userEvent.setup();
    const { action, answer } = heldAction();
    popover(action);
    const summary = screen.getByRole('button', { name: /Campanha \+ Sistema/ });
    await user.click(summary);
    await user.click(within(dialog()).getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(within(dialog()).getByRole('button', { name: T.save }));
    await user.click(within(dialog()).getByRole('button', { name: T.closeDialog }));
    expect(dialog().open).toBe(false);
    const text = ptBR.errors.codes.scope.material_unknown;
    await answer((previous) => ({ ...previous, error: text, saved: false }));
    await user.click(summary);
    expect(within(dialog()).getByRole('alert').textContent).toBe(text);
    // The refused changes are still there to save again.
    expect(within(dialog()).getByRole('switch', { name: 'Livro do Jogador.pdf' }).getAttribute('aria-checked')).toBe('false');
    expect(status()).toBe('1 alteração não salva');
  });

  it('a press on the dimmed page closes with nothing unsaved and asks with a draft; a drag from inside the panel does not close', async () => {
    const user = userEvent.setup();
    popover();
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    // A press that starts inside the panel and ends on the dimmed page.
    fireEvent.pointerDown(within(dialog()).getByRole('switch', { name: T.campaign }));
    fireEvent.click(dialog());
    expect(dialog().open).toBe(true);
    fireEvent.pointerDown(dialog());
    fireEvent.click(dialog());
    expect(dialog().open).toBe(false);
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    await user.click(within(dialog()).getByRole('switch', { name: T.other }));
    fireEvent.pointerDown(dialog());
    fireEvent.click(dialog());
    expect(dialog().open).toBe(true);
    expect(within(dialog()).getByRole('alert').textContent).toBe(T.leaveOne);
  });

  it('"Descartar e fechar" closes and sends nothing', async () => {
    const user = userEvent.setup();
    const action = vi.fn<Action>();
    popover(action);
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    await user.click(within(dialog()).getByRole('switch', { name: T.other }));
    await user.click(within(dialog()).getByRole('button', { name: T.closeDialog }));
    await user.click(within(dialog()).getByRole('button', { name: T.discardClose }));
    expect(dialog().open).toBe(false);
    expect(action).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    expect(within(dialog()).getByRole('switch', { name: T.other }).getAttribute('aria-checked')).toBe('false');
  });

  it('opened again, it shows no earlier saved line or refusal, and each tier\'s filter and page start again', async () => {
    const user = userEvent.setup();
    const { action, answer } = heldAction();
    popover(action);
    const summary = screen.getByRole('button', { name: /Campanha \+ Sistema/ });
    await user.click(summary);
    await user.click(within(dialog()).getByRole('switch', { name: 'Livro do Jogador.pdf' }));
    await user.click(within(dialog()).getByRole('button', { name: T.save }));
    await answer(saved({ ...SCOPE, version: 5, materials: SCOPE.materials.map((m) => (m.id === BOOK ? { ...m, on: false } : m)) }));
    expect(status()).toBe(T.saved);
    await user.type(within(sectionOf('system')).getByRole('searchbox'), 'best');
    await user.click(within(dialog()).getByRole('button', { name: T.close }));
    await user.click(summary);
    expect(status()).toBe('');
    expect((within(sectionOf('system')).getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(within(sectionOf('system')).getByRole('switch', { name: 'Livro do Jogador.pdf' })).toBeTruthy();
    // A refusal, then closed and opened again: no alert.
    await user.click(within(dialog()).getByRole('switch', { name: 'Notas da sessão 12.md' }));
    await user.click(within(dialog()).getByRole('button', { name: T.save }));
    await answer((previous) => ({ ...previous, error: ptBR.errors.codes.scope.material_unknown, saved: false }));
    expect(within(dialog()).getByRole('alert')).toBeTruthy();
    await user.click(within(dialog()).getByRole('button', { name: T.cancel }));
    await user.click(summary);
    expect(within(dialog()).queryByRole('alert')).toBeNull();
  });

  it('Esc in a typed filter clears it and stays there; on an empty filter it reaches the dialog', async () => {
    const user = userEvent.setup();
    popover();
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    const filter = within(sectionOf('system')).getByRole('searchbox') as HTMLInputElement;
    await user.type(filter, 'best');
    await user.keyboard('{Escape}');
    expect(filter.value).toBe('');
    expect(dialog().open).toBe(true);
    await user.keyboard('{Escape}');
    expect(dialog().open).toBe(false);
  });

  it('a tooltip shown by hover hides on Esc with the focus elsewhere, and the dialog is not reached', async () => {
    const user = userEvent.setup();
    popover();
    await user.click(screen.getByRole('button', { name: /Campanha \+ Sistema/ }));
    const info = within(dialog()).getByRole('button', { name: `Sobre: ${T.modelKnowledge}` });
    const tip = document.getElementById(info.getAttribute('aria-describedby')!)!;
    await user.hover(info);
    expect(tip.hidden).toBe(false);
    expect(document.activeElement).not.toBe(info);
    await user.keyboard('{Escape}');
    expect(tip.hidden).toBe(true);
    expect(dialog().open).toBe(true);
  });

  it('closed by the browser with no cancel event, it follows and gives focus back; a click that did not focus the summary still gets it back', async () => {
    popover();
    const summary = screen.getByRole('button', { name: /Campanha \+ Sistema/ });
    // A click with no focus on the button (as in Safari): the focus stays on the page.
    fireEvent.click(summary);
    expect(dialog().open).toBe(true);
    act(() => dialog().close());
    expect(summary.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(summary);
  });
});
