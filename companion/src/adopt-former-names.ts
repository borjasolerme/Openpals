// Imported first by the entry point, before any module reads an OPENPALS_ setting.
import { adoptFormerEnv } from "./former-names.ts";

adoptFormerEnv(process.env);
