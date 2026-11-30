# Contactpoint

Standalone Arabic-first CRM. This system is separate from Tillpoint. Until its connector is verified, Tillpoint's existing CRM remains in service.

## Current slice
- Private username/password login with one-time protected administrator setup.
- Persistent libSQL storage. Hosted deployments require remote storage, not an ephemeral disk.
- Contact profiles, purchase/return history, pipeline stages, tags, notes, follow-up tasks and a private change log.
- Dashboard and contact segments based on recorded data only.
- Arabic RTL interface with mobile layouts.
- Private JSON business-data backup, excluding credentials.

## Explicit limits
The Tillpoint connector is disconnected. No data is copied until pairing is implemented and authorized. No automatic WhatsApp/email, push reminders, invented engagement scores or sample business records. Follow-ups are in-app tasks. Team roles, import/duplicate review and message templates are not part of this slice yet.

## Run
Node 22+, `npm run build` then `npm start`. Local data defaults to a local file. Set JWT_SECRET, SETUP_TOKEN, TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for production. First-run setup requires the setup token. Never commit secrets or local database files.

## Data safety
The database starts empty. Source invoice IDs are unique and customer matching must use stable source identities, not guessed names. Returns are distinct source events. No source write access is planned.
