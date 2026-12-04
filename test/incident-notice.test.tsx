import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let pathname = '/questions';
let search: string | null = null;
vi.mock('next/navigation', () => ({
  usePathname: () => pathname,
  useSearchParams: () => (search === null ? null : new URLSearchParams(search)),
}));

const { IncidentNotice } = await import('@/components/IncidentNotice');
const { IncidentActions } = await import('@/components/IncidentActions');
const { IncidentForm } = await import('@/components/IncidentForm');
const { NO_INCIDENT_ANSWER } = await import('@/app/(signed-in)/administration/incident/form-state');

const NOTICE = { id: '019a0000-0000-7000-8000-00000000a103', textPtBr: 'Troque sua senha <b>agora</b>.', textEn: 'Change your password <b>now</b>.' };
const PT = 'AtençãoIncidente de segurança: Troque sua senha <b>agora</b>.';
const EN = 'WarningSecurity incident: Change your password <b>now</b>.';
const shown = { notice: NOTICE };
const none = { notice: null };

const fetched = vi.fn<typeof fetch>();
const answering = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const text = () => screen.queryByRole('status')?.textContent ?? null;
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});
async function setVisibility(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
}

beforeEach(() => {
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
  pathname = '/questions';
  search = null;
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the security-incident notice (Story 10.3)', () => {
  it('says the text of the interface language as plain text, as a warning that cannot be closed, and nothing while none is shown', async () => {
    const { rerender, container } = render(<IncidentNotice incident={shown} language="pt-BR" />);
    expect(text()).toBe(PT);
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-status="warning"]')).not.toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    rerender(<IncidentNotice incident={{ notice: NOTICE }} language="en" />);
    expect(text()).toBe(EN);
    rerender(<IncidentNotice incident={none} language="en" />);
    expect(container.innerHTML).toBe('');
    await settle();
    // What the layout read is not read again on a load.
    expect(fetched).not.toHaveBeenCalled();
  });

  it('appears and goes on a change of page, and a change of the query alone is one', async () => {
    const { rerender } = render(<IncidentNotice incident={none} language="pt-BR" />);
    fetched.mockImplementation(() => answering({ notice: NOTICE }));
    pathname = '/files';
    rerender(<IncidentNotice incident={none} language="pt-BR" />);
    await settle();
    expect(text()).toBe(PT);
    expect(fetched.mock.calls[0]![0]).toBe('/api/v1/incident-notice');

    fetched.mockImplementation(() => answering({ notice: null }));
    search = 'page=2';
    rerender(<IncidentNotice incident={none} language="pt-BR" />);
    await settle();
    expect(text()).toBeNull();
    expect(fetched).toHaveBeenCalledTimes(2);
    // The same address again reads nothing.
    rerender(<IncidentNotice incident={none} language="pt-BR" />);
    await settle();
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('reads again when the tab becomes visible, and not when it is hidden', async () => {
    render(<IncidentNotice incident={none} language="en" />);
    fetched.mockImplementation(() => answering({ notice: NOTICE }));
    await setVisibility('hidden');
    expect(fetched).not.toHaveBeenCalled();
    await setVisibility('visible');
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(text()).toBe(EN);
  });

  it('a new reading of the layout replaces what was read', async () => {
    const { rerender } = render(<IncidentNotice incident={shown} language="pt-BR" />);
    rerender(<IncidentNotice incident={{ notice: null }} language="pt-BR" />);
    expect(text()).toBeNull();
    rerender(<IncidentNotice incident={{ notice: NOTICE }} language="pt-BR" />);
    expect(text()).toBe(PT);
    await settle();
    expect(fetched).not.toHaveBeenCalled();
  });

  it('a failed or malformed re-read keeps the line shown; a successful null removes it', async () => {
    for (const failure of [
      () => Promise.reject(new TypeError('offline')),
      () => answering({ code: 'x' }, 500),
      () => answering({ code: 'session.required' }, 401),
      () => answering({ code: 'limit.request_rate' }, 429),
      () => answering(null),
      () => answering({}),
      () => answering({ notice: { id: 'x', textPtBr: 1 } }),
      () => Promise.resolve(new Response('not json')),
    ]) {
      pathname = '/questions';
      const { rerender } = render(<IncidentNotice incident={shown} language="pt-BR" />);
      fetched.mockImplementation(failure);
      pathname = '/files';
      rerender(<IncidentNotice incident={shown} language="pt-BR" />);
      await settle();
      expect(text()).toBe(PT);
      fetched.mockImplementation(() => answering({ notice: null }));
      pathname = '/rules';
      rerender(<IncidentNotice incident={shown} language="pt-BR" />);
      await settle();
      expect(text()).toBeNull();
      cleanup();
    }
  });

  it('the Enter that ends an IME composition is left to it; any other adds no line break', async () => {
    render(<IncidentForm labelledBy="x" language="en" action={vi.fn()} />);
    const box = screen.getByLabelText('Text in Portuguese');
    const composing = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
    box.dispatchEvent(composing);
    expect(composing.defaultPrevented).toBe(false);
    const plain = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    box.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(true);
  });
});

describe('the administrator\'s actions on the notice (Story 10.3)', () => {
  it('"Enviar por e-mail" and "Retirar" each confirm first, then post the notice and the change', async () => {
    const posted: [string | null, string | null][] = [];
    const action = vi.fn(async (_previous: unknown, form: FormData) => {
      posted.push([form.get('id') as string | null, form.get('change') as string | null]);
      return { error: null };
    });
    render(<IncidentActions noticeId={NOTICE.id} mailable sending={false} language="pt-BR" action={action} />);
    await userEvent.click(screen.getByRole('button', { name: 'Enviar por e-mail' }));
    expect(screen.getByRole('dialog').textContent).toContain('Enviar o aviso por e-mail?');
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await settle();
    await userEvent.click(screen.getByRole('button', { name: 'Retirar' }));
    expect(screen.getByRole('dialog').textContent).toContain('Ele sai de todas as telas');
    await userEvent.click(screen.getByRole('button', { name: 'Retirar aviso' }));
    await settle();
    expect(posted).toEqual([
      [NOTICE.id, 'mail'],
      [NOTICE.id, 'withdraw'],
    ]);
  });

  it('a notice already mailed offers only "Retirar", which says that the rest stop; a refusal shows as an alert', async () => {
    const action = vi.fn(async () => ({ error: 'Recusado.' }));
    render(<IncidentActions noticeId={NOTICE.id} mailable={false} sending language="en" action={action} />);
    expect(screen.queryByRole('button', { name: 'Send by email' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    expect(screen.getByRole('dialog').textContent).toContain('the emails not sent yet will not be sent');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(action).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw notice' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toBe('Recusado.');
  });

  it('the form posts both texts and the mail choice; Enter adds no line break; a refusal stays beside its field with what was typed', async () => {
    const forms: Record<string, string>[] = [];
    const action = vi.fn(async (previous: { serial: number }, form: FormData) => {
      forms.push(Object.fromEntries([...form.entries()].map(([name, value]) => [name, String(value)])));
      return { serial: previous.serial + 1, errors: { textEn: 'Write the text.' }, error: null };
    });
    render(<IncidentForm labelledBy="x" language="en" action={action} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    await userEvent.type(screen.getByLabelText('Text in Portuguese'), 'Aviso{Enter}curto');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Also send by email' }));
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await settle();
    expect(forms).toEqual([{ textPtBr: 'Avisocurto', textEn: '', mail: 'true' }]);
    expect(screen.getByRole('alert').textContent).toBe('Write the text.');
    expect(screen.getByLabelText('Text in English').getAttribute('aria-invalid')).toBe('true');
    expect((screen.getByLabelText('Text in Portuguese') as HTMLTextAreaElement).value).toBe('Avisocurto');
    expect(NO_INCIDENT_ANSWER.serial).toBe(0);
  });
});
