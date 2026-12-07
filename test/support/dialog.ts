/**
 * jsdom has no modal dialogs: the smallest stand-in for showModal() and close(), installed once per test file (the
 * scope dialog, from 2026-12-07, in the shell's, the conversation's and the scope panel's tests).
 */
export function installDialogStandIn(): void {
  if (typeof HTMLDialogElement.prototype.showModal !== 'function') {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  }
}
