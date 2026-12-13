import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { MINIMUM_BACKEND_CONTRACT_VERSION, compareVersions, meetsMinimum, parseVersion } from '@/server/contract';

import { CONTRACT_PATH } from './support/servers';

describe('contract version', () => {
  it('parses major.minor.patch only', () => {
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('10.0.0')).toEqual([10, 0, 0]);
    for (const invalid of ['1.2', '1.2.3.4', 'v1.2.3', '01.2.3', '1.2.3-rc.1', ' 1.2.3', '', '1..3', 'a.b.c', '1234567890.0.0']) {
      expect(parseVersion(invalid), invalid).toBeNull();
    }
    expect(parseVersion(1)).toBeNull();
    expect(parseVersion(null)).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(compareVersions([1, 10, 0], [1, 9, 0])).toBeGreaterThan(0);
    expect(compareVersions([0, 9, 9], [1, 0, 0])).toBeLessThan(0);
    expect(compareVersions([2, 0, 0], [1, 99, 99])).toBeGreaterThan(0);
    expect(compareVersions([1, 0, 1], [1, 0, 0])).toBeGreaterThan(0);
    expect(compareVersions([1, 0, 0], [1, 0, 0])).toBe(0);
  });

  it('accepts the minimum and newer, refuses older or malformed versions', () => {
    // Dice in an answer (2026-12-13): it reads the `roll` tier word of a turn's tier event, declared from 1.100.0 (a done
    // turn with one and no reference is shown).
    // Where an artifact is valid (2026-12-13): it reads `scope` on an artifact and its list, sends it with a new artifact and
    // a saved draft, and changes it (`PUT …/artifacts/{artifactId}/scope`), added in 1.99.0.
    // The GM's own content (2026-12-13): it reads the `own` tier word of a turn's tier event, declared from 1.98.0 (a
    // done turn with one and no reference is shown, not replaced by the silent sentence). 1.97.0 (a draft in the rules
    // area) changed nothing this interface reads.
    // Approve all (2026-12-12): it approves every pending proposal of a material or a system (`POST
    // …/proposals/approvals`) and reads each proposal's `advice`, added in 1.96.0.
    // Password rules (2026-12-11): it shows request.password_too_simple and its params.missing, from 1.95.0.
    // Dice (2026-12-10): it sends rolls of any die from d2 to d1000, which the backend keeps from 1.94.0.
    // Chat sidebar (2026-12-10): it lists and starts conversations of the `stories` area, understood from 1.93.0.
    // The scope panel (2026-12-07): it reads each scope material's `addedAt` and `place`, added in 1.92.0.
    // F15: it reads whether an administrator does not administer because the session was not signed in with Google
    // (`Me.administrationNeedsGoogle`), and `Me.administrator` is true only in a session signed in with Google, from 1.91.0.
    // Story 10.5: it reads the first-run guidance's state (`Me.firstRun`) and stores it (`firstRun` in `PATCH
    // /account/preferences`), and a first sign-in creates no system and no campaign, added in 1.90.0.
    // Story 10.4: it opens the sample library (`POST /sample-library`), reads the sample system's materials, record types
    // and records (`/systems/{id}/sample...`) and the `sample` mark of systems and campaigns, added in 1.89.0.
    // Story 10.3: it reads the security-incident notice (`GET /incident-notice`), and administrators publish, mail and
    // withdraw it (`/administration/incident-notice`), added in 1.88.0.
    // Story 10.2: it names the version of the terms it shows (`termsVersion`), reads whether the account accepted the
    // current one (`Me.termsAccepted`) and accepts it (`POST /account/terms`), added in 1.87.0.
    // Story 9.10: it reads whether the spending ceiling is reached (`GET /spending`), and the ceiling and its level (`GET
    // /administration/server`), added in 1.86.0.
    // Story 9.9: administrators read and change the settings (`GET` and `PUT /administration/settings`), added in 1.85.0.
    // Story 9.8: it reads why an account is blocked automatically (`automaticBlock`) and makes that permanent (`PUT
    // /administration/blocks/{accountId}/permanent`), and a refused sign-in says until when, added in 1.84.0.
    // Story 9.7: administrators block, unblock and delete accounts (`PUT` and `DELETE /administration/blocks/{accountId}`,
    // `DELETE /administration/accounts/{accountId}`), added in 1.83.0.
    // Story 9.6: administrators change the allowlist (`PUT` and `DELETE /administration/allowlist/{accountId}`), added in
    // 1.82.0.
    // Story 9.5: administrators read the accounts and the server (`GET /administration/accounts`, `GET
    // /administration/server`), added in 1.81.0.
    // Story 9.4: every call made for a visitor may be refused for the request rate (`limit.request_rate`), added in 1.80.0.
    // Story 9.3: it reads the account's use of its limits (`GET /account/usage`) and the `limit` refusals, added in
    // 1.79.0.
    // Story 9.1: it reads whether the account is an administrator (`Me.administrator`) and the audit log
    // (`GET /administration/audit`), added in 1.78.0.
    // Story 8.7 part B: it reads what a deletion of the account takes (`GET /account/deletion`) and deletes the account
    // (`DELETE /account`, `session.reauthentication_required`), added in 1.77.0.
    // Story 8.6 part B: it reads and asks for the account's data export (`GET`/`POST /account/export`) and downloads
    // its archive (`GET /account/exports/{id}/file`), added in 1.76.0.
    // Story 8.6 part A: it reads a material's `original` and downloads it (`GET /materials/{id}/original`), added in
    // 1.75.0.
    // Story 8.5: it shows the wait of a 429 (`request.too_many_attempts`, `request.mail_limit`, `params.retryAfterSeconds`)
    // and sends the visitor's address (`X-Client-Address`), added in 1.74.0.
    // Story 8.4 part B: it asks to change the address (`POST /account/email`), checks a link (`POST
    // /account/email/check`) and confirms it (`POST /account/email/confirm`), added in 1.73.0.
    // Story 8.4 part A: it reads the account (`GET /account`), stores its language and theme (`PATCH
    // /account/preferences`), changes the password (`POST /account/password`) and reads a sign-in's stored `language`
    // and `theme`, added in 1.72.0.
    // Story 8.3: it asks for a recovery link (`POST /password-recovery`), checks one (`POST /password-recovery/check`)
    // and sets a new password with it (`POST /password-recovery/reset`), added in 1.71.0.
    // Story 8.2 part A: it signs in with a password (`POST /sign-in/password`), added in 1.70.0.
    // Story 8.1 part B: it reads a sign-up's `pending` and sends a pending sign-up again (`POST /sign-up/resend`), added
    // in 1.69.0.
    // Story 8.1 part A: it asks whether password sign-up is open (`GET /sign-up`), signs up (`POST /sign-up`) and opens a
    // confirmation link (`POST /sign-up/confirm`), added in 1.68.0.
    // Story 7.6 part B: it checks a finished draft's balance before it is saved (`POST …/campaigns/{campaignId}/
    // balance-checks`), reads that check (`GET /balance-checks/{checkId}`) and names it in a draft's save
    // (`balanceCheckId`), added in 1.67.0.
    // Story 7.6 part A: it checks an artifact's balance (`POST …/artifacts/{artifactId}/balance-checks`) and reads an
    // artifact's `balanceCheck`, added in 1.66.0.
    // Story 7.5 part B: it checks a rule before it is saved (`POST …/campaigns/{campaignId}/rule-checks`), reads that
    // check (`GET /rule-checks/{checkId}`) and names it and a record to override in a save (`ruleCheckId`, `overrides`),
    // added in 1.65.0.
    // Story 7.5 part A: it checks a rule artifact against the rules in play (`POST …/artifacts/{artifactId}/rule-checks`)
    // and reads an artifact's `ruleCheck`, added in 1.64.0.
    // Story 7.3: it reads whether a stored turn's party was set (`StoredTurn.partySet`), added in 1.63.0.
    // Story 7.2: it reads a campaign's item encyclopedia (`GET …/campaigns/{campaignId}/items`), added in 1.62.0.
    // Story 7.1: it reads a campaign's party size and level (`Campaign.partySize`, `partyLevel`) and replaces them
    // (`PUT …/campaigns/{id}/party`), added in 1.61.0.
    // Story 6.4 part B: it keys the pending rolls in browser storage with the account's id (`Me.id`), added in 1.60.0.
    // Story 6.4 part A: it keeps a Shield's rolls (`…/shields/{shieldId}/rolls`: POST, GET and DELETE) and reads a Shield
    // deletion's real roll count, added in 1.59.0.
    // Story 6.2 part B: it moves a note to another Shield (`PUT …/artifacts/{artifactId}/shield`) and reads a Shield
    // deletion's real note count with its 202, added in 1.58.0.
    // Story 6.2 part A: it writes and lists a Shield's notes (`…/shields/{shieldId}/notes`) and reads an artifact's
    // `shieldId`, added in 1.57.0.
    // Story 6.1 part B: it previews and deletes a Shield (`…/shields/{shieldId}/deletion`, `DELETE …/shields/{shieldId}`),
    // added in 1.56.0.
    // Story 6.1 part A: it lists, adds, opens and renames a campaign's Shields (`…/campaigns/{id}/shields`), added in
    // 1.55.0.
    // Story 5.7 part A: it exports artifacts from the artifact page (`GET …/artifacts/export`), added in 1.54.0.
    // Story 5.6 part B: it lists the artifacts shared into a campaign with their `sharedFrom` (`ArtifactSummary`) and
    // reads a conversation deletion's artifact `shared`, added in 1.53.0.
    // Story 5.6 part A: it shares an artifact with other campaigns of its system (`PUT …/sharing`), reads an artifact's
    // `sharedWith` and `sharedFrom`, and opens an artifact shared into the campaign read-only, added in 1.52.0.
    // Story 5.5 part B: it relates an artifact to a record (`POST …/relations`), removes a relation
    // (`DELETE …/relations/{recordId}`), lists the records it can be related to (`…/relation-targets`), and reads an
    // artifact's `related` and a campaign record's `related`, added in 1.51.0.
    // Story 5.5 part A: it marks an artifact as overriding a record (`PUT …/override`), removes the mark, lists the
    // records it can override (`/override-targets`), and reads an artifact's `overrides` and a conversation deletion's
    // artifact `overrides`, added in 1.50.0.
    // Story 5.4 part B: it reads a conversation deletion's saved `artifacts` and deletes the ticked ones with it
    // (`POST /conversations/{conversationId}/deletion`), added in 1.49.0.
    // Story 5.4 part A: it saves a draft as an artifact (`POST /turns/{turnId}/artifact`), declines and reopens its save
    // (`/turns/{turnId}/save-decline`), reads a stored turn's `saving` and an artifact's `conversationId` and
    // `references`, added in 1.48.0 (Story 5.3 part B's 1.47.0 added the draft's proposal, read here too).
    // Story 5.3 part A: it asks a draft (`NewTurn.kind`) and reads a stored turn's `kind`, added in 1.46.0.
    // Story 5.2 part B: it deletes an artifact and shows a deleted artifact's reference as removed, added in 1.45.0.
    // Story 5.2: it edits an artifact, lists and opens its versions and restores one, added in 1.44.0.
    // Story 5.1 part B: it reads an artifact's reference (`kind` artifact, `artifactId`, `artifactVersion`), added in 1.43.0.
    // Story 5.1: it writes, lists and opens a campaign's artifacts, added in 1.42.0.
    // Story 4.5 part B: it deletes a record on a system's and a campaign's record page, added in 1.41.0.
    // Story 4.5 part A: it corrects a record on a system's and a campaign's record page and reads a record's version,
    // added in 1.40.0 (Story 4.4 part B's 1.39.0 named any record type key, which this frontend already read).
    // Story 4.4 part A: it lists and decides ontology proposals, lists a system's terms and reads a record type's key and
    // origin, added in 1.38.0.
    // Story 4.3 part C: it reads record references (`kind`, a record's name, type and fields) and record citations in an
    // answer, added in 1.37.0.
    // Story 4.3 part B: it reads record results in a search, filters a search by record type and opens a record from a
    // campaign, added in 1.36.0.
    // Story 4.3: it lists a record type's records and opens a record and its version's pages, added in 1.35.0.
    // Story 4.2: it reads a report's records by type and the warning report.records_unread, added in 1.34.0.
    // Story 4.1: it lists a system's record types, added in 1.33.0.
    // Story 3.12: it bookmarks answers, reads `bookmarked` on turns and lists the saved answers, added in 1.32.0.
    // Story 3.11: it dismisses an answer and undoes the dismissal, added in 1.31.0.
    // Story 3.10 part B: it previews and deletes a conversation, added in 1.30.0.
    // Story 3.10: it lists, reads and renames conversations by area and continues one, added in 1.29.0.
    // Story 3.9: it creates and reads searches of the library, added in 1.28.0. Story 3.8: it reads done's modelKnowledge and the model tier event, added in 1.27.0. Story 3.7: the frontend shows
    // each reference's tier and the answer's tier events, added in 1.26.0. Story 3.6: it
    // reads and changes a campaign's scope settings, added in 1.25.0 (with the current-scope page, Story 3.5); 1.24.0
    // added a material's deletion, a superseded version's removal and `superseded` (Story 3.4 part B).
    expect(MINIMUM_BACKEND_CONTRACT_VERSION).toBe('1.100.0');
    expect(meetsMinimum('1.100.0')).toBe(true);
    expect(meetsMinimum('1.100.1')).toBe(true);
    expect(meetsMinimum('1.99.0')).toBe(false);
    expect(meetsMinimum('1.98.0')).toBe(false);
    expect(meetsMinimum('1.97.0')).toBe(false);
    expect(meetsMinimum('1.96.0')).toBe(false);
    expect(meetsMinimum('1.95.0')).toBe(false);
    expect(meetsMinimum('1.94.0')).toBe(false);
    expect(meetsMinimum('1.93.0')).toBe(false);
    expect(meetsMinimum('1.92.0')).toBe(false);
    expect(meetsMinimum('1.91.0')).toBe(false);
    expect(meetsMinimum('1.90.0')).toBe(false);
    expect(meetsMinimum('1.89.0')).toBe(false);
    expect(meetsMinimum('1.88.0')).toBe(false);
    expect(meetsMinimum('1.87.0')).toBe(false);
    expect(meetsMinimum('1.86.0')).toBe(false);
    expect(meetsMinimum('1.84.0')).toBe(false);
    expect(meetsMinimum('1.83.0')).toBe(false);
    expect(meetsMinimum('1.82.0')).toBe(false);
    expect(meetsMinimum('1.81.0')).toBe(false);
    expect(meetsMinimum('1.80.0')).toBe(false);
    expect(meetsMinimum('1.79.0')).toBe(false);
    expect(meetsMinimum('1.77.0')).toBe(false);
    expect(meetsMinimum('1.76.0')).toBe(false);
    expect(meetsMinimum('1.75.0')).toBe(false);
    expect(meetsMinimum('1.74.0')).toBe(false);
    expect(meetsMinimum('1.73.0')).toBe(false);
    expect(meetsMinimum('1.72.0')).toBe(false);
    expect(meetsMinimum('1.71.0')).toBe(false);
    expect(meetsMinimum('1.70.0')).toBe(false);
    expect(meetsMinimum('1.69.0')).toBe(false);
    expect(meetsMinimum('1.68.0')).toBe(false);
    expect(meetsMinimum('1.66.0')).toBe(false);
    expect(meetsMinimum('1.65.0')).toBe(false);
    expect(meetsMinimum('1.64.0')).toBe(false);
    expect(meetsMinimum('1.63.0')).toBe(false);
    expect(meetsMinimum('1.62.0')).toBe(false);
    expect(meetsMinimum('1.61.0')).toBe(false);
    expect(meetsMinimum('1.60.0')).toBe(false);
    expect(meetsMinimum('1.59.0')).toBe(false);
    expect(meetsMinimum('1.57.0')).toBe(false);
    expect(meetsMinimum('1.56.0')).toBe(false);
    expect(meetsMinimum('1.55.0')).toBe(false);
    expect(meetsMinimum('1.54.0')).toBe(false);
    expect(meetsMinimum('1.53.0')).toBe(false);
    expect(meetsMinimum('1.52.0')).toBe(false);
    expect(meetsMinimum('1.51.0')).toBe(false);
    expect(meetsMinimum('1.50.0')).toBe(false);
    expect(meetsMinimum('1.49.0')).toBe(false);
    expect(meetsMinimum('1.48.0')).toBe(false);
    expect(meetsMinimum('1.47.0')).toBe(false);
    expect(meetsMinimum('1.46.0')).toBe(false);
    expect(meetsMinimum('1.45.0')).toBe(false);
    expect(meetsMinimum('1.44.0')).toBe(false);
    expect(meetsMinimum('1.43.0')).toBe(false);
    expect(meetsMinimum('1.42.0')).toBe(false);
    expect(meetsMinimum('1.41.0')).toBe(false);
    expect(meetsMinimum('1.40.0')).toBe(false);
    expect(meetsMinimum('1.39.0')).toBe(false);
    expect(meetsMinimum('1.38.0')).toBe(false);
    expect(meetsMinimum('1.37.0')).toBe(false);
    expect(meetsMinimum('1.36.0')).toBe(false);
    expect(meetsMinimum('1.35.0')).toBe(false);
    expect(meetsMinimum('1.34.0')).toBe(false);
    expect(meetsMinimum('1.33.0')).toBe(false);
    expect(meetsMinimum('1.32.0')).toBe(false);
    expect(meetsMinimum('1.31.0')).toBe(false);
    expect(meetsMinimum('1.30.0')).toBe(false);
    expect(meetsMinimum('1.29.0')).toBe(false);
    expect(meetsMinimum('1.28.0')).toBe(false);
    expect(meetsMinimum('1.27.0')).toBe(false);
    expect(meetsMinimum('1.26.0')).toBe(false);
    expect(meetsMinimum('1.25.0')).toBe(false);
    expect(meetsMinimum('1.24.0')).toBe(false);
    expect(meetsMinimum('1.24.1')).toBe(false);
    expect(meetsMinimum('1.23.0')).toBe(false);
    expect(meetsMinimum('1.22.0')).toBe(false);
    expect(meetsMinimum('1.21.0')).toBe(false);
    expect(meetsMinimum('1.20.0')).toBe(false);
    expect(meetsMinimum('1.19.0')).toBe(false);
    expect(meetsMinimum('1.18.0')).toBe(false);
    expect(meetsMinimum('1.17.0')).toBe(false);
    expect(meetsMinimum('1.16.0')).toBe(false);
    expect(meetsMinimum('1.15.0')).toBe(false);
    expect(meetsMinimum('1.14.0')).toBe(false);
    expect(meetsMinimum('1.13.0')).toBe(false);
    expect(meetsMinimum('1.12.0')).toBe(false);
    expect(meetsMinimum('1.11.0')).toBe(false);
    expect(meetsMinimum('1.10.0')).toBe(false);
    expect(meetsMinimum('1.9.0')).toBe(false);
    expect(meetsMinimum('1.8.0')).toBe(false);
    expect(meetsMinimum('1.6.0')).toBe(false);
    expect(meetsMinimum('1.5.0')).toBe(false);
    expect(meetsMinimum('1.4.0')).toBe(false);
    expect(meetsMinimum('1.3.0')).toBe(false);
    expect(meetsMinimum('1.2.0')).toBe(false);
    expect(meetsMinimum('1.1.0')).toBe(false);
    expect(meetsMinimum('1.0.0')).toBe(false);
    expect(meetsMinimum('2.0.0')).toBe(true);
    expect(meetsMinimum('0.9.0')).toBe(false);
    expect(meetsMinimum('0.99.99')).toBe(false);
    expect(meetsMinimum('1.0')).toBe(false);
    expect(meetsMinimum(undefined)).toBe(false);
    expect(meetsMinimum('1.2.0', '1.10.0')).toBe(false);
  });

  it('requires the version of the committed contract, the backend\'s ContractVersions.PUBLIC_API', () => {
    // contracts/public.json is the backend's openapi/public.json, copied: a version that differs between the two
    // repositories, or a minimum left behind, fails here.
    const contract = JSON.parse(readFileSync(CONTRACT_PATH, 'utf8')) as { info: { version: string } };
    expect(contract.info.version).toBe(MINIMUM_BACKEND_CONTRACT_VERSION);
  });

  it('refuses a malformed minimum', () => {
    expect(() => meetsMinimum('1.0.0', 'one')).toThrow();
  });
});
