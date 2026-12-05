/* IA de VIVI exécutée dans le téléphone (WebGPU). Facultatif : si ça échoue, l'appli utilise le serveur puis les textes écrits. */
let gen = null, loading = null;
export async function load(onProg) {
  if (gen) return gen;
  if (!loading) loading = (async () => {
    if (!navigator.gpu) throw new Error('pas de WebGPU');
    const T = await import('/ai/transformers.web.min.js');
    T.env.allowLocalModels = false;
    T.env.backends.onnx.wasm.wasmPaths = '/ai/';
    T.env.backends.onnx.wasm.numThreads = 1;
    gen = await T.pipeline('text-generation', 'onnx-community/Qwen2.5-0.5B-Instruct', { device: 'webgpu', dtype: 'q4f16', progress_callback: onProg });
    return gen;
  })();
  try { return await loading; } catch (e) { loading = null; throw e; }
}
export async function reply(ctx, text) {
  const g = await load();
  const msgs = [{ role: 'system', content: ctx.system }].concat(ctx.history || [], [{ role: 'user', content: text }]);
  const out = await g(msgs, { max_new_tokens: ctx.tokens || 56, do_sample: true, temperature: 0.7, top_p: 0.9, repetition_penalty: 1.1 });
  const m = out && out[0] && out[0].generated_text;
  return Array.isArray(m) ? String(m[m.length - 1].content || '') : String(m || '');
}
