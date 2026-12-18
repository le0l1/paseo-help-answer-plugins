import { createServer } from "node:http";
import { build } from "esbuild";
const { outputFiles } = await build({ entryPoints: ["tests/mobile-preview.tsx"], bundle: true, write: false,
  platform: "browser", format: "iife", target: "chrome120", jsx: "automatic", define: { "process.env.NODE_ENV": '"development"' },
  alias: { "react-native": "react-native-web", "@getpaseo/plugin/client/ui": "./tests/mobile-preview-ui.tsx",
    "@getpaseo/plugin/client": "./tests/mobile-preview-sdk.tsx" },
});
createServer((request, response) => {
  if (request.url === "/app.js") { response.setHeader("content-type", "text/javascript"); response.end(outputFiles[0].contents); }
  else { response.setHeader("content-type", "text/html"); response.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paseo 手机回复建议</title><style>body{margin:0}*{box-sizing:border-box}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>'); }
}).listen(4179, "127.0.0.1", () => console.log("Mobile preview: http://127.0.0.1:4179"));
