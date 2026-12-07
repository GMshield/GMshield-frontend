import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { UsageMeter } from '@/components/UsageMeter';
import { limitSize, resetText } from '@/limits';
import { errorText } from '@/messages';

afterEach(cleanup);

const meter = (used: number, language: 'pt-BR' | 'en' = 'pt-BR') => {
  const { container } = render(
    <UsageMeter limit="questions" use={{ value: 100, used, resetsAt: '2026-12-04T03:00:00Z' }} language={language} />,
  );
  return container.firstElementChild as HTMLElement;
};

describe('UsageMeter (Story 9.3)', () => {
  it('79%: the plain bar and no word', () => {
    const shown = meter(79);
    expect(shown.dataset.level).toBe('normal');
    expect(shown.textContent).toBe('Perguntas hoje79 de 100 perguntasZera em 4 de dez., 00:00');
  });

  it('80%: the warning colour and its word', () => {
    const shown = meter(80);
    expect(shown.dataset.level).toBe('warning');
    expect(shown.textContent).toContain('Perto do limite');
  });

  it('99% still warns; 100% and past it, the danger colour and its word, the bar full', () => {
    expect(meter(99).dataset.level).toBe('warning');
    for (const used of [100, 120]) {
      const shown = meter(used);
      expect(shown.dataset.level).toBe('reached');
      expect(shown.textContent).toContain('Limite atingido');
      expect(shown.querySelector('progress')?.value).toBe(100);
    }
  });

  it('a limit of 0 is a stop, with no reset (Story 9.9)', () => {
    const { container } = render(<UsageMeter limit="questions" use={{ value: 0, used: 0, resetsAt: '2026-12-04T03:00:00Z' }} language="pt-BR" />);
    expect(container.textContent).toBe('Perguntas hoje0 de 0 perguntasSuspensas');
    const said = (limit: string, value: number, language: 'pt-BR' | 'en') =>
      errorText({ category: 'limit', code: `limit.${limit}`, params: { limit, value, used: 0, resetsAt: '2026-12-04T03:00:00Z' } }, language);
    expect(said('questions', 0, 'pt-BR')).toBe('As perguntas estão suspensas no momento.');
    expect(said('pages', 0, 'en')).toBe('Page processing is suspended at the moment.');
    expect(said('questions', 5, 'pt-BR')).toContain('limite de 5 perguntas por dia');
  });

  it('is named, and reads in English too', () => {
    const shown = meter(80, 'en');
    expect(screen.getByRole('progressbar', { name: 'Questions today' })).toBeTruthy();
    expect(shown.textContent).toBe('Questions today80 of 100 questionsNear the limitResets on Dec 4, 00:00');
  });

  it('a size is in megabytes of 1024 x 1024 bytes and never rounds up to the limit', () => {
    expect(limitSize(500 * 1024 ** 2, 'pt-BR')).toBe('500 MB');
    expect(limitSize(500 * 1024 ** 2 - 1, 'pt-BR')).toBe('499,9 MB');
    expect(limitSize(0, 'en')).toBe('0 MB');
  });

  it('a reset is said in Brasília time, and never when it is not a moment', () => {
    expect(resetText('2027-01-01T02:59:00Z', 'pt-BR')).toBe('31 de dez., 23:59');
    for (const none of [null, undefined, 'amanhã']) {
      expect(resetText(none, 'pt-BR')).toBeNull();
    }
  });
});
