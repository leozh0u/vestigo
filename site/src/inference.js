import { InferenceSession, Tensor, env } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

env.wasm.numThreads = 1;
async function download(path) {
  const response = await fetch(path);
  if (!response.ok) throw Error("Model resource unavailable");
  const reader = response.body.getReader();
  const parts = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    self.postMessage({ loaded: value.byteLength });
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
self.onmessage = async ({ data }) => {
  try {
    const [runtime, model] = await Promise.all([
      download(wasm),
      download("/atlas.onnx"),
    ]);
    env.wasm.wasmBinary = runtime;
    const session = await InferenceSession.create(model, {
      executionProviders: ["wasm"],
    });
    const output = await session.run({
      pixels: new Tensor("uint8", data, [1, 160, 160, 3]),
    });
    self.postMessage({ scores: [...output.regions.data] });
    await session.release();
  } catch (error) {
    console.error(error);
    self.postMessage({ error: true });
  }
};
