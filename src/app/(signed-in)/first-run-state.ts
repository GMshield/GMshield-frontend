/**
 * The state of a name form of the first-run guidance (Story 10.5): the name as typed (kept after a refusal), the refusal
 * under the field (null when there is none), and a count of the answers, so the field starts again from the name the
 * backend stored once it is created.
 */
export type FirstRunNameState = {
  readonly name: string;
  readonly error: string | null;
  readonly serial: number;
};
