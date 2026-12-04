import { TERMS_VERSION } from '@/terms';

/** What the acceptance page shows after a refused try: the text, whether it is about the box, and the version to accept. */
export type AcceptTermsFormState = {
  readonly termsAccepted: boolean;
  readonly termsVersion: string;
  readonly error: string | null;
  readonly field: 'terms' | null;
};

export const INITIAL_ACCEPT_TERMS_FORM: AcceptTermsFormState = {
  termsAccepted: false,
  termsVersion: TERMS_VERSION,
  error: null,
  field: null,
};
