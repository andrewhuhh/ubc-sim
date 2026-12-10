// The one page global the client's net/social.js needs at import (core/diag.js listens for visibilitychange), for
// tests that run the real client Social in the Worker runtime. Import it before the client modules.
globalThis.document ??= { addEventListener() {}, hidden: false };
