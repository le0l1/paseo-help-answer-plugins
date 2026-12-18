import { build } from "esbuild";
import { Script } from "node:vm";
import { resolve } from "node:path";
const root = resolve(process.argv[2] || ".");
for (const [entry, platform] of [["index.client.tsx", "browser"], ["index.server.ts", "node"]]) {
  const { outputFiles } = await build({ absWorkingDir: root, entryPoints: [entry], bundle: true,
    packages: "external", write: false, platform, format: "cjs", target: "es2018", logLevel: "silent" });
  for (const file of outputFiles) new Script(file.text, { filename: entry + ".bundle.js" });
  console.log(JSON.stringify({ root, entry, compiled: true, javascriptSyntax: "valid", target: "es2018" }));
}
