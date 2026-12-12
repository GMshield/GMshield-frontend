# Configuration reference

Every setting the frontend reads, with its default and its checks, test mode, and the rule for giving the one secret
as a file.

## Settings

Read from the environment and checked when the server starts. A refused start writes one log line
that names the settings, never a value, and exits with status 78.
[`.env.example`](../.env.example) lists them with an empty secret, for a start by hand (copied to the
git-ignored `.env.local`).

| Setting | Meaning |
|---|---|
| `GMSHIELD_BACKEND_URL` | the backend's address, `http` or `https` (required outside test mode). An `https` address (production: `https://gmshield-backend:8443`) is verified by Node, chain and host name; the private authority's certificate reaches Node through `NODE_EXTRA_CA_CERTS`, below |
| `NODE_EXTRA_CA_CERTS` | Node's own setting, read once at start: the file of the private authority's certificate, `/run/gmshield/certs/ca.crt`, set by the pipeline contract. Without it an `https` backend is not trusted: every call fails and `/api/health` answers 503 (`health.backend_unreachable` with the certificate error's code) |
| `GMSHIELD_FRONTEND_CREDENTIAL` | the service credential sent as `Authorization: Bearer` on every backend call (required outside test mode, secret): 32 to 512 characters of `A-Z a-z 0-9 . _ ~ + / = -`, the same value as the backend's, written by GMshield-pipeline's `deploy/data-credentials.sh` into `frontend.env` |
| `GMSHIELD_MODE` | unset, or `test` |
| `GMSHIELD_CONTACT_EMAIL` | optional, any mode: the address a blocked account is told to write to, one plain address (`A-Z a-z 0-9 . _ + -`, "@", a dotted domain); `resenhasecretarpg@gmail.com` when unset |
| `GMSHIELD_ALLOWED_HOSTS` | optional, any mode: the comma-separated `host[:port]` values the frontend answers, compared case-insensitively and exactly with the request's `Host` (the port counts: `localhost:3000` does not allow `localhost:3001`). Outside test mode any other `Host` gets 421 `request.misdirected`; test mode ignores it. A malformed entry (empty, a space, a scheme, a path, a port outside 1 to 65535 or with a leading zero) refuses the start. Unset (the default) answers every host. Production sets it (in `.gmshield/pipeline.toml` `[deploy] env`, since 2026-12-11): `gmshield.app,gmshield-frontend:3000,localhost:3000`, which keeps the deploy probe, the monitor, passive ZAP and the owner's SSH tunnel working. The first entry becomes `security.txt`'s `Canonical` when it is a dotted name without a port, so it must be the public host |
| `GMSHIELD_CLIENT_ADDRESS_HEADER` | optional, any mode: the name of the incoming header that holds the visitor's IP address as a trusted proxy in front of the frontend sets it, such as `cf-connecting-ip` once the Cloudflare tunnel ships; read in lower case, letters, digits and "-", never a header the frontend forwards or sets (`x-client-address`, `authorization`, `cookie`, `host`...). A literal IP in it goes to the backend as `x-client-address`. Unset (the default) sends no address, and the backend's per-address limits stay off; only set it where every request passes that proxy, or a browser could choose its own address |

## Test mode

`GMSHIELD_MODE=test` is set only by the pipeline, never in `.gmshield/pipeline.toml`. It needs no
secret: the service credential is the fixed, public `gmshield-test-mode-frontend-credential-not-a-secret`,
the same as the backend's test mode, and a `GMSHIELD_FRONTEND_CREDENTIAL` beside test mode is refused
(`mode.test_with_production_secret`). The backend is `http://stand-in-backend:8080` unless `GMSHIELD_BACKEND_URL` is set:
the `stand-in-backend` image of this repository, which answers every path of
`contracts/public.json` with a valid example and any other path with a 404 problem detail. For
sign-in, its examples send the browser from "Continuar com Google" to `/auth/google/callback`,
whose relay gets the example `signed_in` answer, and `GET /api/v1/me` answers its example username:
a sign-in that needs no Google and no state. The develop
pipeline's throwaway copy runs this way: `.gmshield/pipeline.toml` starts the `stand-in-backend` stage beside it
(`[[staging.companions]]`).

## Secret as a file

The frontend's one secret, `GMSHIELD_FRONTEND_CREDENTIAL`, may also come as a file of that
name in the fixed folder `/run/gmshield/secrets`, beside `/run/gmshield/certs`. Without the folder nothing changes. Any
other file in it is ignored.

- The value is the file's whole content (UTF-8) with one trailing line end (`\n` or `\r\n`) removed. It then meets
  the same checks and trimming as the same value from the environment; an empty or blank file counts as unset
  (`setting.missing`).
- Refused at start, naming the setting and never a value or a file's content: the name both in the environment (not
  blank) and in a file (`setting.environment_and_file`); a file that cannot be read, is not a regular file (a
  directory, a link to nothing) or is larger than 64 KiB, or is not UTF-8 (`setting.file_unusable`). Test mode beside
  the file is refused as beside the variable (`mode.test_with_production_secret`).
- The file is read once per process (`currentSettings()` keeps it), so a changed file takes effect only after a
  restart. Its value is never written into `process.env`, so no child process inherits it.

The pipeline does not mount the folder yet: until then the credential comes from `frontend.env`.
