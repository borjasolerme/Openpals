// Imported first by every entry point, before any module reads an OMB_ setting at load time.
import { adoptOpenpalsEnv } from "./app-identity.mjs";

adoptOpenpalsEnv(process.env);
