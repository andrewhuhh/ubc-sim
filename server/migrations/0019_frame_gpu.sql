-- The reporting session's GPU as a coarse family (vendor, model words and ANGLE backend; no driver or device ids,
-- core/diag.js gpuFamily) and whether its driver compiles shaders in parallel (KHR_parallel_shader_compile).
ALTER TABLE frame_reports ADD COLUMN gpu TEXT NOT NULL DEFAULT '';
ALTER TABLE frame_reports ADD COLUMN par INTEGER NOT NULL DEFAULT 0;
