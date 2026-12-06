// Imported first by every entry point, before any module reads an OPENPALS_ setting or picks the data folder.
import { homedir } from "node:os";
import path from "node:path";
import { DATA_DIR_NAME } from "./app-identity.mjs";
import { adoptFormerDataDir } from "./data-dir-lease.mjs";
import { adoptFormerEnv } from "./former-names.mjs";

adoptFormerEnv(process.env);
adoptFormerDataDir(process.env.OPENPALS_DATA_DIR || path.join(homedir(), DATA_DIR_NAME));
