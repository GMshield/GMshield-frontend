# Sign-in, sign-up and sessions

How a visitor becomes a signed-in game master and stays one: sign-in with Google, the session cookie and its renewal,
sign-up and sign-in with a password, password recovery, the password rules, and the terms of use and privacy notice.
The backend alone decides; the frontend relays and keeps the cookies.

## Sign-in with Google

The backend alone talks to Google; the frontend relays.

- `/sign-in` signed out is the sign-in screen: "Continuar com Google" (the one solid pill), links to the
  two texts, and the preferences form. The pill is a plain form post to `POST /sign-in/google`
  (a Route Handler, so the browser always navigates in full): it asks the backend for an attempt
  (`POST /api/v1/sign-in/google`), keeps the attempt token in `__Host-gmshield-sign-in` (600 s)
  and answers 303 to the authorization URL, only when it is Google's
  (`https://accounts.google.com`) or the frontend's own callback path, `/auth/google/callback?…`.
  That same-origin path is what the backend's test-mode stand-in sends; it is accepted in any mode
  and is harmless, since it only leads back to this site.
- `GET /auth/google/callback` (a top-level GET, so the `SameSite=Lax` cookie comes along and the
  proxy's same-origin rule, which covers state-changing methods only, lets it through) sends the
  cookie's token with `state`, `code` or `error` to `POST /api/v1/sign-in/google/callback`. A known
  account: the session token goes into `__Host-gmshield-session` and the visitor lands on `/questions`, or
  on the page an ended session left (below). A first sign-in: `/sign-in/username`. Anything else: `/sign-in?signIn=<code>`, the attempt cookie
  cleared. `/sign-in` shows only the codes listed in `src/app/sign-in/notice.ts`.
- `/sign-in/username`: the username and the acceptance of the terms and the privacy notice
  (`UsernameForm`, `useActionState`, which also works without JavaScript). A taken or invalid
  username, or unticked terms, come back under the field; an attempt that is over goes back to
  the sign-in screen.
- `/sign-in` signed in: `GET /api/v1/me` with the session token in `X-Session-Token`, then
  `/questions`. "Sair" (in the account menu) calls `DELETE /api/v1/session` and
  clears the cookie. An ended session (`session.required`) goes through `GET /sign-in/ended`,
  which clears the stale session cookie and answers 303 to the sign-in screen with "Sua sessão
  terminou.".
- Every sign-in cookie is `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`, and is cleared
  by setting it again with the same attributes and `Max-Age=0`. Nothing logs a token, a code, an
  email address or a username.

## Sessions that rotate and end

- `__Host-gmshield-session` holds `<token>.<renew-after in epoch seconds>`, for `expiresInSeconds`
  of the backend's grant: what is left of the session's absolute lifetime, which only the backend
  sets (`GMSHIELD_SESSION_ABSOLUTE_TIMEOUT`, 7 days by default; the cookie follows it up to the
  browsers' 400-day cap, and falls back to 7 days for a grant without a lifetime). A value without the suffix (Story
  1.9) is due for renewal at once. In the session's last renew-after window the backend grants a
  renew-after equal to what is left, and the cookie never gets one beyond its own life, so the
  last window does not renew on every request.
- `src/proxy.ts` renews a due token on a document visit (a GET or HEAD with
  `Sec-Fetch-Dest: document`, or with no `Sec-Fetch-Dest` header at all, from an older browser) or
  a Server Action (a POST with `Next-Action`), except on `/sign-in`, `/auth`, `/api/health` and
  `/session/renew`: `POST /api/v1/session/renewal` with the old token. On success the new cookie
  is set on the answer and the request goes on with the new token in its own cookie header, so
  nothing visible changes. `session.already_renewed` (another request renewed first) or a backend
  that does not answer: the request goes on with the token it has. `session.required` on a
  document visit: 303 to `/sign-in/ended?next=<path and query>`.
- Every other request passes through unchanged: router RSC fetches, prefetches and any other
  `fetch` (`Sec-Fetch-Dest: empty`), and the browser's speculative loads (`Sec-Purpose: prefetch`,
  also `prefetch;prerender`, or `Purpose: prefetch`), which say `document` but may be dropped. The router may drop such an answer, and a renewed cookie with
  it, which would leave a token that turns stale once the overlap ends; its page, route or action
  meets the backend's answer itself. Next.js removes its own router headers (`rsc`,
  `next-router-prefetch`) before the proxy runs, so the proxy goes by `Sec-Fetch-Dest` and
  `Next-Action`, which reach it.
- Only sign-in and renewal replace a token. When the backend answers `session.renewal_required`
  (the account's seal version rose), a page sends the browser to `GET /session/renew?next=<page>`, which
  renews, sets the cookie and goes back; any failure there ends at `/sign-in/ended`.
- A call the browser makes itself (an upload's requests, a question, a roll, a search) cannot follow that redirect.
  `src/client/session-renewal.ts` handles it: every such call goes through `fetchRenewing`, and an upload's requests
  through `SessionRenewingHttpStack`. On `session.renewal_required` they post to `POST /session/renew` (204 with the
  new cookie; 401 `session.ended` when it fails), then send the call again, once. Calls refused at the same moment share
  one renewal. A second refusal or a failed renewal is shown as before. Without this, an account changed while files
  were on their way (an administrator allowing it, a password changed on another device) failed every one of them.
- `/sign-in/ended?next=` keeps a safe `next` for an hour in `__Host-gmshield-return`; the next
  sign-in (Google's callback or the username step) lands there and clears it. A `next` that is not
  a path of this site (`//host`, `\`, a scheme, control characters) or that names `/sign-in`,
  `/auth`, `/api` or `/session/renew` becomes `/`.

## Sign up with a password and confirm the address

Public contracts 1.68.0 and 1.69.0. `/sign-in` asks the backend
whether password sign-up is open (`signUpOpen`, `GET /api/v1/sign-up`; false when closed, refused or unreachable) and,
only then, links "Criar conta com e-mail e senha" to `/sign-up`. `/sign-up` shows `SignUpForm` (username, email,
password with its rules as hints, the terms with both texts linked, and "Criar conta", the screen's one solid pill),
then "ou" and "Continuar com Google" (the same plain post to `/sign-in/google`, an outlined pill) and the way back to
`/sign-in`; while closed it says "O cadastro ainda não está aberto" with no form. `signUpAction` sends what was typed (the
username and the address trimmed, the password as typed) with the interface's language: the same 202 whatever the
address leads to `/sign-up/sent` ("Confirme seu endereço pelo link que enviamos.", naming no address); a refusal
comes back under its field (`username_taken`/`username_invalid`, `email_invalid`, `password_too_short`/`_too_long`/
`_too_simple`/`_breached`, `terms_required`; anything else above the form), with the username, the address and the terms kept and
the password typed again; `sign_up_closed` goes back to `/sign-up`. A signed-in visitor at `/sign-up` goes on to
`/questions`. The username and password fields have no `maxLength` (a cut would hide a pasted value); the backend
refuses with its code. The mail's link opens `/confirm?token=` (`src/app/confirm/page.tsx`), a page that changes
nothing, so a mail scanner uses nothing up: "Confirme sua conta", the password chosen at sign-up and "Confirmar" (the
one solid pill, `ConfirmSignUpForm`). A token that is not 43 characters of Base64url goes straight to
`/sign-in?signIn=request.confirmation_invalid` and never reaches the backend. `confirmSignUpAction` (same-origin) posts
`{token, password}` to `POST /api/v1/sign-up/confirm`: the right password grants the first session, any session the
browser already had is ended first (`endSession`), the new cookie is set, the return cookie cleared, the layout
revalidated, and the visitor lands on `/questions`. A wrong password (`request.password_wrong`) comes back under the
field and the link stays usable; a bad, expired or used link goes to `/sign-in?signIn=request.confirmation_invalid` (a known
notice); a closed sign-up to `/sign-up`; anything else stays above the form. `/sign-up` and `/confirm` never renew
(`NO_RENEWAL_PATHS`) and are never a return path (`safeReturnPath`). Nothing logs a password, a token or an address.

- The stand-in answers sign-up open, a sign-up with 202 (with a pending, see "Enviar de novo" below), and a confirmation (token and
  password) with the example session.
- "Enviar de novo" (public contract 1.69.0): every 202 of the sign-up carries `pending` (43 characters of
  Base64url), which `signUpAction` keeps in `__Host-gmshield-pending` (HttpOnly, Secure, SameSite=Lax, Path=/,
  Max-Age 3600) before going to `/sign-up/sent`; an answer without a usable one clears an earlier cookie. While the
  cookie holds a pending, `/sign-up/sent` shows `ResendSignUpForm`: "Enviar de novo", an outlined pill posting to
  `resendSignUpAction` (same-origin), which sends `{pending, language}` to `POST /api/v1/sign-up/resend` and answers
  with an inline `Notice` (signed-out pages have no toasts): "Enviamos o link de novo." on success;
  `request.pending_invalid` (or no cookie) clears the cookie and says "Este pedido expirou." with the link "Cadastre-se
  de novo." to `/sign-up` (the button goes); `sign_up_closed` goes to `/sign-up`; any other failure is said above the
  button and the cookie stays. A successful confirmation clears the cookie. The pending never reaches the page, a URL
  or a log line. `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.69.0; the stand-in answers a sign-up with a fixed pending and a
  resend with 202 and no body.

## Sign in with a password

Public contract 1.70.0. While password sign-up is open, `/sign-in` shows
`PasswordSignInForm` first ("Nome de usuário ou e-mail", "Senha" and "Entrar", the screen's one solid pill; no
`maxLength`), then "ou" and "Continuar com Google" as an outlined pill, as on `/sign-up`; while closed, Google alone,
solid, as before. `passwordSignInAction` (same-origin, works without JavaScript) sends `{login, password, language}`
(the login trimmed, the password as typed) to `POST /api/v1/sign-in/password`:

- `signed_in`: any session the browser had is ended first (`endSession`), the new cookie is set, the pending
  sign-up's cookie cleared, the layout revalidated, and the visitor goes to the return path (`__Host-gmshield-return`, then cleared) or `/questions`.
- `unconfirmed`: its `pending` goes into `__Host-gmshield-pending` (an unusable one clears the cookie) and the visitor
  goes to `/sign-up/sent`, with "Enviar de novo".
- `request.account_blocked` (403): `/sign-in?signIn=request.account_blocked`, a known notice that says "Esta conta está
  bloqueada." with a `mailto:` link "Fale conosco: <address>"; Google's relay leads to the same notice.
- `request.sign_up_closed`: back to `/sign-in`, which then has no form.
- `request.credentials_wrong` (the one answer for every wrong case) or any other failure: the message above the form,
  the login kept and the password typed again.
- The contact address is the setting `GMSHIELD_CONTACT_EMAIL` (`resenhasecretarpg@gmail.com` by default).
- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.70.0. The stand-in signs in any login with the example session; a login that
  holds "pendente" answers `unconfirmed` with the sign-up's pending, "bloqueada" 403 `request.account_blocked`, and
  "errada" 400 `request.credentials_wrong` (only that route's login is read from a body).

## Recover a forgotten password

Public contract 1.71.0. While password sign-up is open, `/sign-in` shows
"Esqueci minha senha" under the password form, linking to `/forgot-password`; while closed, no link.

- `/forgot-password` (`ForgotPasswordForm`: "E-mail" and "Enviar link", the screen's one solid pill, then the way back
  to `/sign-in`; a signed-in visitor goes on to `/questions`; while closed, "A recuperação de senha ainda não está aberta"
  with no form). `requestRecoveryAction` (same-origin, works without JavaScript) sends `{email, language}` (the
  address trimmed) to `POST /api/v1/password-recovery`: the same 202 whatever the address leads to
  `/forgot-password/sent` ("Se houver uma conta com este endereço, enviamos um link. Ele vale por 30 minutos.",
  naming no address); `request.email_invalid` comes back under the field with the address kept; `sign_up_closed`
  back to `/forgot-password`; anything else above the form.
- The mail's link opens `/reset-password?token=`, which checks it without using it (`POST
  /api/v1/password-recovery/check`). A usable link shows "Nova senha" (with sign-up's password rules as the hint) and
  "Salvar senha", the one solid pill (`ResetPasswordForm`, the token in a hidden field). A token that is not 43
  characters of Base64url (never sent), or one the backend calls `request.recovery_invalid`, shows "Este link não vale
  mais" with "Pedir outro link" (solid, to `/forgot-password`); `sign_up_closed` says recovery is not open; any other
  failure says the link could not be opened, with the reason. A signed-in visitor may use the page too.
- `resetPasswordAction` (same-origin) posts `{token, password}` (the password as typed) to `POST
  /api/v1/password-recovery/reset`. Accepted (every session of the account ended by the backend): any session the
  browser had is ended first (`endSession`), the new cookie is set, the return and pending sign-up cookies are
  cleared, the layout revalidated, and the visitor lands on `/questions`, as after a confirmation. A password the
  rules refuse (`password_too_short`, `_too_long`, `_too_simple`, `_breached`) comes back under the field and the link stays usable;
  `recovery_invalid` goes to `/reset-password` without the token (the dead-link page), `sign_up_closed` to
  `/forgot-password` (which says recovery is not open); anything else above the form.
- `/forgot-password` and `/reset-password` never renew (`NO_RENEWAL_PATHS`) and are never a return path
  (`safeReturnPath`). Nothing logs an address, a token or a password.
- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.71.0. The stand-in answers a request with 202, every check with 204, and a
  reset with the example session.

## Show or hide a password

Every password field is a `PasswordInput` (`src/components/PasswordInput.tsx`): an eye button inside its right end shows
or hides what was typed, named after the field ("Mostrar nova senha"). The field starts hidden and hides again when its
form is sent, and the browser never checks its spelling. Use it for any new password field.

## Password rules with a live checklist

Public contract 1.95.0. A new password needs an uppercase letter, a number and a special character, and the forms say so while the visitor
types. (The earlier hint had a sentence on breached passwords that read as a promise of a breach scanner.)

- The hint under the new password on sign-up, reset and change (`signUp.passwordHint`) is gone. In its place
  `PasswordStrength` (the field's `aria-describedby`) shows a checklist (12 to 128 characters, an uppercase letter,
  a number, a special character), each item met or not met by its mark and in words for screen readers, and a
  four-step meter, "Força: fraca / razoável / boa / forte". Only the level is `aria-live="polite"`, so typing is not
  interrupted on every keystroke; the checklist is read through `aria-describedby`.
- `src/password-rules.ts` mirrors the backend's `PasswordRules` on the NFC form, in code points: uppercase is
  `\p{Uppercase}`, a number `\p{Nd}`, special any code point that is neither a letter nor an `Nd` digit, spaces
  included. The score is local, with no library: a rule missing (over 128 characters included) is weak; all four met is fair, and 16 or more
  characters, 20 or more, and 10 or more distinct characters each add a step, up to strong.
- It guides only: every form still submits, and the backend decides. `request.password_too_simple` comes back under
  the field, its `params.missing` (`uppercase`, `digit`, `special`) said in words as one list ("A senha precisa de
  uma letra maiúscula e um número."); unknown kinds are left out. The breach refusal stays a server error, shown
  only when the backend refuses. Each form tags what was typed with its action state, so after a refusal (React
  empties the fields) the checklist follows the emptied field; a submit clears it too, since an accepted change
  may redirect back to the same page with no new state.
- `MINIMUM_BACKEND_CONTRACT_VERSION` is 1.95.0. Deploy order: the backend first.

## The terms of use and the privacy notice

Public contract 1.87.0. `/terms` and `/privacy` show the
published texts in both languages, with their date and the contact address (`contactEmail()`), to anyone.

- The texts are `legal.terms.sections` and `legal.privacy.sections`; `{contact}` becomes a `mailto:` link.
- Both share one version, `TERMS_VERSION` in `src/terms.ts`. A change of either text is a new date, there and in the
  backend (`SignIn.TERMS_VERSION`). A test fails when it differs from the one in `contracts/public.json`.
- Sign-up and the username step send the version they showed. `request.terms_outdated` comes back under the box, with the
  box empty, the rest kept, and the current version to accept next.
- An account on an older version (`Me.termsAccepted` false) is sent by the signed-in layout to `/accept-terms?next=`,
  and goes on to `next` after accepting. There it can also sign out, read the texts or open `/account`, which then shows
  in `AccountOnly`, with none of the app's navigation. A page already open is asked at its next full load.
- An unsafe `next` becomes `/questions`. No session, an ended one or one to renew comes back to the question.
- `MINIMUM_BACKEND_CONTRACT_VERSION` was 1.87.0 (then 1.88.0). Deploy order: the backend first,
  then the frontend.
- A later release that only changes the texts ships the frontend first, then the backend, and does not raise
  `MINIMUM_BACKEND_CONTRACT_VERSION`. The other order would send every account to `/accept-terms` with an old date the
  backend refuses. Until the backend follows, only new sign-ups (and accounts still on an even older version) are refused.
- Versions: `2026-12-03`, then `2026-12-11` (the privacy notice names Cloudflare, which
  carries the site's traffic and keeps the backup copies held outside the server, encrypted). Contract unchanged (1.94.0).
