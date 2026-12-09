---
type: changed
---
unlock-check counts the incremental-marking steps V8 runs on the main thread as GC, as it does the collections it already left out, and checks itself with an 8 ms synchronous probe that must still fail
