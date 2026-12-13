import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = (name: string) => readFileSync(join(process.cwd(), 'src/components', name), 'utf8');

describe('the bar above the page beside an open source view', () => {
  it('keeps the scope button at least as wide as its icons, so it never covers the search button', () => {
    expect(/\.popover \{([^}]*)\}/.exec(css('ScopePopover.module.css'))?.[1]).toContain('min-width: 5rem;');
  });

  it('drops the system name at 560px and the scope text at 480px of bar', () => {
    expect(css('ContextBar.module.css')).toMatch(/@container bar \(max-width: 560px\) \{\s*\.system,\s*\.separator \{\s*display: none;/);
    expect(css('ScopePopover.module.css')).toMatch(/@container bar \(max-width: 480px\) \{[\s\S]*?\.trigger > :not\(:first-child\) \{\s*display: none;/);
  });
});
