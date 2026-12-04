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

  it('moves nothing on the page\'s first load, whatever is already done', () => {
    render(guide({ system: SYSTEM }));
    expect(document.activeElement).toBe(document.body);
    cleanup();
    render(guide({ system: SYSTEM, campaignDone: 'Campanha «Primeira campanha» criada.' }));
    expect(document.activeElement).toBe(document.body);
  });
});
