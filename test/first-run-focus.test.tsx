import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Story 10.5 review: once a step's "Criar" succeeds, its form gives way to the done sentence, so focus moves to the next
 * step's control (step 2's name field, then step 3's button); the page's first load moves nothing.
 */
vi.mock('@/app/(signed-in)/first-run-actions', () => ({
  createFirstSystemAction: vi.fn(),
  createFirstCampaignAction: vi.fn(),
  finishFirstRunAction: vi.fn(),
  openSampleFromFirstRunAction: vi.fn(),
  reopenFirstRunAction: vi.fn(),
  skipFirstRunAction: vi.fn(),
}));

// The shell's uploads, which step 3's button opens (without them it is disabled, and a disabled button takes no focus).
vi.mock('@/components/uploads/UploadsProvider', () => ({ useOptionalUploads: () => ({ openUpload: vi.fn() }) }));

// The material's refresher renders nothing; here it leaves a mark saying it is there and for which state.
vi.mock('@/components/MaterialRefresher', () => ({
  MaterialRefresher: ({ state }: { readonly state: string }) => <span data-testid="refresher" data-state={state} />,
}));

const { FirstRunGuide } = await import('@/components/FirstRunGuide');
type Props = Parameters<typeof FirstRunGuide>[0];

const TEXTS: Props['texts'] = {
  title: 'Guia de início',
  lead: 'Três passos.',
  openSample: 'Abrir a biblioteca de exemplo',
  skip: 'Pular',
  steps: 'Passos do guia de início',
  stepNumbers: ['Passo 1', 'Passo 2', 'Passo 3'],
  doneMark: 'Feito',
  system: { title: 'Crie um sistema', lead: 'O sistema.', name: 'Nome do sistema', suggested: 'Sistema sem nome', submit: 'Criar' },
  campaign: { title: 'Crie uma campanha', lead: 'A mesa.', name: 'Nome da campanha', suggested: 'Primeira campanha', submit: 'Criar', locked: 'Depois do passo 1.' },
  material: { title: 'Adicione um material', lead: 'Um livro.', add: 'Adicionar um material', locked: 'Depois do passo 2.' },
  finished: { title: 'Pronto', ask: 'Fazer a primeira pergunta' },
};
const CAMPAIGN_DONE = 'Campanha «Primeira campanha» criada.';
type MaterialProp = NonNullable<Props['material']>;
const materialIn = (state: MaterialProp['state'], review: MaterialProp['closing']['review'] = null): MaterialProp => ({
  done: 'Material «Livro.pdf» enviado.',
  state,
  closing: { lines: ['Uma linha.'], review },
});
const SYSTEM = { id: '0190a0b0-0000-7000-8000-000000000030', done: 'Sistema «Sistema sem nome» criado.' };

const guide = (props: Partial<Props>) => (
  <FirstRunGuide texts={TEXTS} system={null} campaignDone={null} material={null} materialFailed={null} {...props} />
);

afterEach(() => cleanup());

describe('focus after a step is done', () => {
  it('moves to step 2\'s name field once the system is created, then to step 3\'s button once the campaign is', () => {
    const { rerender } = render(guide({}));
    screen.getByLabelText('Nome do sistema').focus();

    rerender(guide({ system: SYSTEM }));
    expect(document.activeElement).toBe(screen.getByLabelText('Nome da campanha'));

    rerender(guide({ system: SYSTEM, campaignDone: 'Campanha «Primeira campanha» criada.' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adicionar um material' }));
  });

  it('moves to step 3\'s button when steps 1 and 2 are done in the same render', () => {
    const { rerender } = render(guide({}));
    rerender(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adicionar um material' }));
  });

  it('moves to the closing card\'s first control once the material step is done: the review link, else the question', () => {
    const { rerender } = render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE }));
    rerender(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE, material: materialIn('processing') }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fazer a primeira pergunta' }));
    cleanup();

    const again = render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE }));
    again.rerender(
      guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE, material: materialIn('needs_review', { href: '/files/x', label: 'Revisar «Livro.pdf»' }) }),
    );
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Revisar «Livro.pdf»' }));
  });

  it('moves nothing on the page\'s first load, whatever is already done', () => {
    render(guide({ system: SYSTEM }));
    expect(document.activeElement).toBe(document.body);
    cleanup();
    render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE }));
    expect(document.activeElement).toBe(document.body);
    cleanup();
    render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE, material: materialIn('processing') }));
    expect(document.activeElement).toBe(document.body);
  });
});

describe('the closing card follows a moving material', () => {
  it('reads the page again while the material moves, and not once it is to review or ready', () => {
    for (const state of ['uploading', 'waiting', 'processing'] as const) {
      render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE, material: materialIn(state) }));
      expect(screen.getByTestId('refresher').dataset.state).toBe(state);
      cleanup();
    }
    for (const state of ['needs_review', 'ready'] as const) {
      render(guide({ system: SYSTEM, campaignDone: CAMPAIGN_DONE, material: materialIn(state) }));
      expect(screen.queryByTestId('refresher'), state).toBeNull();
      cleanup();
    }
  });
});
