import { defineConfig } from "vite";
import { readdirSync, readFileSync, unlinkSync } from "node:fs";
import { resolve } from "node:path";

export default defineConfig({
  build: { rollupOptions: { output: { manualChunks: { three: ["three"] } } } },
  plugins: [
    {
      name: "one-flight",
      apply: "build",
      writeBundle({ dir }) {
        const folder = resolve(dir, "opening");
        const { src, compact } = JSON.parse(
          readFileSync(resolve(folder, "intro.json")),
        );
        for (const file of readdirSync(folder)) {
          if (
            /^(intro|compact)-[a-f0-9]+\.mp4$/.test(file) &&
            ![src, compact].includes("/opening/" + file)
          )
            unlinkSync(resolve(folder, file));
        }
      },
    },
  ],
});
