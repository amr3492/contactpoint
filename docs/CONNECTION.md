# Shared Tillpoint connection

Planned: one versioned GET-only API at `/api/export/v1/customers` and `/api/export/v1/sales`. Contactpoint receives only these scopes. A separate ERP consumer receives its own key and scopes.

Pairing must authenticate both administrators, bind exact source and destination origins, use a short-lived one-time code, and transfer a scoped credential server-to-server. Never put API keys in URLs or browser storage. Tillpoint stores only credential hashes. Revocation is per consumer. Each incremental feed has an opaque monotonic sequence cursor and tombstones, with idempotent destination upserts.

No automatic external messaging is included. Local CRM notes/tasks must be retained during initial source import and must not be overwritten on subsequent invoice sync.
