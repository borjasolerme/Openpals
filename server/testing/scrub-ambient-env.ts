// Side-effect import that scrubs ambient settings before a module snapshots them (scripts/mcp-server.ts reads
// OPENPALS_URL / OPENPALS_PORT at evaluation). Import order is the contract: keep it above the module under test.
import { isAmbientKey } from "./ambient-env.ts";

for (const key of Object.keys(process.env)) {
  if (isAmbientKey(key)) delete process.env[key];
}
