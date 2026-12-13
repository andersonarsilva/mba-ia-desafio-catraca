import { registerHooks } from "node:module";
import { join } from "node:path";

const SOURCE_ROOT = join(__dirname, "..");
const ALIAS_PREFIX = "@/";

registerHooks({
  resolve(specifier, context, nextResolve) {
    const target = specifier.startsWith(ALIAS_PREFIX) ? join(SOURCE_ROOT, specifier.slice(ALIAS_PREFIX.length)) : specifier;
    return nextResolve(target, context);
  },
});
