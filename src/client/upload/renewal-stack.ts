import type { HttpRequest, HttpResponse, HttpStack } from 'tus-js-client';

import { asksForRenewal, renewSession } from '@/client/session-renewal';

/**
 * Wraps a tus HTTP stack so that a request refused with `session.renewal_required` renews the session and is sent
 * again, once: the upload goes on by itself, and tus never sees the refusal. Without it, an account changed while files
 * were on their way (an administrator allowing it, for one) failed every one of them. Any other answer, a renewal that
 * fails, and a second refusal pass through.
 */
export class SessionRenewingHttpStack implements HttpStack {
  constructor(
    private readonly inner: HttpStack,
    private readonly renew: () => Promise<boolean> = renewSession,
  ) {}

  createRequest(method: string, url: string): HttpRequest {
    return new SessionRenewingRequest(this.inner, method, url, this.renew);
  }

  getName(): string {
    return `session-renewing(${this.inner.getName()})`;
  }
}

class SessionRenewingRequest implements HttpRequest {
  private readonly headers = new Map<string, string>();
  private progress: ((bytesSent: number) => void) | null = null;
  private current: HttpRequest;
  private aborted = false;

  constructor(
    private readonly stack: HttpStack,
    private readonly method: string,
    private readonly url: string,
    private readonly renew: () => Promise<boolean>,
  ) {
    this.current = stack.createRequest(method, url);
  }

  getMethod(): string {
    return this.method;
  }

  getURL(): string {
    return this.url;
  }

  setHeader(header: string, value: string): void {
    this.headers.set(header, value);
    this.current.setHeader(header, value);
  }

  getHeader(header: string): string | undefined {
    return this.current.getHeader(header);
  }

  setProgressHandler(handler: (bytesSent: number) => void): void {
    this.progress = handler;
    this.current.setProgressHandler(handler);
  }

  async send(body: unknown): Promise<HttpResponse> {
    const response = await this.current.send(body);
    if (!this.refused(response) || !(await this.renew()) || this.aborted) {
      // As an aborted request does: its sender no longer listens.
      return response;
    }
    this.current = this.stack.createRequest(this.method, this.url);
    for (const [header, value] of this.headers) {
      this.current.setHeader(header, value);
    }
    if (this.progress !== null) {
      this.current.setProgressHandler(this.progress);
    }
    return this.current.send(body);
  }

  abort(): Promise<void> {
    this.aborted = true;
    return this.current.abort();
  }

  getUnderlyingObject(): unknown {
    return this.current.getUnderlyingObject();
  }

  /** A HEAD has no body to say why it was refused: its 401 is tried once through a renewal all the same. */
  private refused(response: HttpResponse): boolean {
    if (this.method.toUpperCase() === 'HEAD') {
      return asksForRenewal(response.getStatus(), null, true);
    }
    let problem: unknown = null;
    try {
      problem = JSON.parse(response.getBody());
    } catch {
      return false;
    }
    return asksForRenewal(response.getStatus(), problem);
  }
}
