import type { HttpRequest, HttpResponse, HttpStack } from 'tus-js-client';

import { rateSeconds, rateWaitOf } from '@/request-rate';

const TOO_MANY_REQUESTS = 429;

/**
 * Wraps a tus HTTP stack so that a request refused for the request rate (Story 9.4) waits as told and is sent again, as
 * often as it takes: the upload goes on by itself, and tus never sees the refusal. Any other answer passes through.
 */
export class RateWaitingHttpStack implements HttpStack {
  constructor(
    private readonly inner: HttpStack,
    private readonly wait: (milliseconds: number) => Promise<void> = (milliseconds) =>
      new Promise((resolve) => setTimeout(resolve, milliseconds)),
  ) {}

  createRequest(method: string, url: string): HttpRequest {
    return new RateWaitingRequest(this.inner, method, url, this.wait);
  }

  getName(): string {
    return `rate-waiting(${this.inner.getName()})`;
  }
}

class RateWaitingRequest implements HttpRequest {
  private readonly headers = new Map<string, string>();
  private progress: ((bytesSent: number) => void) | null = null;
  private current: HttpRequest;
  private aborted = false;

  constructor(
    private readonly stack: HttpStack,
    private readonly method: string,
    private readonly url: string,
    private readonly wait: (milliseconds: number) => Promise<void>,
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
    for (;;) {
      const response = await this.current.send(body);
      const seconds = this.refusedFor(response);
      if (seconds === null) {
        return response;
      }
      await this.wait(seconds * 1000);
      if (this.aborted) {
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
    }
  }

  abort(): Promise<void> {
    this.aborted = true;
    return this.current.abort();
  }

  getUnderlyingObject(): unknown {
    return this.current.getUnderlyingObject();
  }

  /** The seconds to wait, or null for an answer that is no refusal for the rate. A HEAD has no body to say which it is. */
  private refusedFor(response: HttpResponse): number | null {
    if (response.getStatus() !== TOO_MANY_REQUESTS) {
      return null;
    }
    const told = response.getHeader('Retry-After');
    if (this.method.toUpperCase() === 'HEAD') {
      return told === undefined || told === null ? null : rateSeconds(told);
    }
    let problem: unknown = null;
    try {
      problem = JSON.parse(response.getBody());
    } catch {
      return null;
    }
    const wait = rateWaitOf(problem);
    return wait === null ? null : rateSeconds(told ?? wait);
  }
}
