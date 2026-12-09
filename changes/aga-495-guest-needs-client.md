---
type: fixed
---
POST /api/session no longer makes a guest account for a request without the game client's X-UBCSim-Protocol header (400 no_protocol); existing sessions are unaffected.
