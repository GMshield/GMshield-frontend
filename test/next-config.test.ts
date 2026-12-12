import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

/** The files the proxy skips get `nosniff` from next.config (ZAP 10021, found by the post-deploy scan of gmshield.app). */
describe('next.config headers', () => {
  it('sends nosniff on every built file and the favicon, which the proxy does not see', async () => {
    const rules = await nextConfig.headers!();
    for (const source of ['/_next/static/:path*', '/favicon.ico', '/apple-icon.png']) {
      const rule = rules.find((r) => r.source === source);
      expect(rule?.headers, source).toEqual([{ key: 'X-Content-Type-Options', value: 'nosniff' }]);
    }
  });
});
