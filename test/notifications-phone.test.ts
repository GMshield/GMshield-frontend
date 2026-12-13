import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const css = (name: string) => readFileSync(join(process.cwd(), 'src/components', name), 'utf8');
/** The rules of a sheet's phone blocks (a block ends at the first brace on its own in the first column). */
const phone = (name: string) =>
  [...css(name).matchAll(/@media \(max-width: 767px\) \{\n([\s\S]*?)\n\}/g)].map((block) => block[1]).join('\n');

describe("the bell's list on a phone", () => {
  // As wide as the page, it ran 28px past the left of the window while it was anchored to the bell, which the account
  // menu's button follows in the bar.
  it('is anchored to the end of the bar and not to the bell, so it stays inside the window', () => {
    expect(phone('notifications/Notifications.module.css')).toMatch(/\.center \{\s*position: static;/);
    expect(phone('Shell.module.css')).toMatch(/\.barEnd \{\s*position: relative;/);
  });
});
