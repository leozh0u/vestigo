import { InferenceSession, Tensor, env } from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";

env.wasm.numThreads = 1;
env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
self.onmessage = async ({ data }) => {
  try {
    const session = await InferenceSession.create("/atlas.onnx", {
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
