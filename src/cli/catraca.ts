import "./module-aliases";
import { EXIT_INTERNAL, runCli } from "./commands";

runCli(process.argv.slice(2))
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.log(JSON.stringify({ ok: false, error: "internal_error", message }));
    process.exitCode = EXIT_INTERNAL;
  });
