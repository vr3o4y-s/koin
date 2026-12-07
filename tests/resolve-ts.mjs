// Lets Node's built-in test runner load the app's TypeScript as the app imports it: the "@/" path
// alias and imports without a file extension ("./currency" -> ./currency.ts). Node strips the types.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";

const root = new URL("../", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    let spec = specifier.startsWith("@/") ? new URL(specifier.slice(2), root).href : specifier;
    const local = spec.startsWith(".") || spec.startsWith("file:");
    if (local && !/\.(?:[cm]?[jt]sx?|json)$/.test(spec)) {
      const base = new URL(spec, context.parentURL ?? root).href;
      const found = [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find((u) => existsSync(new URL(u)));
      if (found) spec = found;
    }
    return next(spec, context);
  },
});
