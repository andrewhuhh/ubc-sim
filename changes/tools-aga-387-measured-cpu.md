---
type: changed
---
unlock-check's profiler retry measures each slow frame's CPU time with the main thread's own CPU clock instead of counting samples at a nominal 250 µs, which read about 25% low; both passes show wall time and CPU work.
