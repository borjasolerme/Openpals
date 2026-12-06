// Plain ESM so Electron's main process and the server enforce exactly the same lease protocol.
export {
  acquireDataDirLease,
  acquireDataDirLeaseForProcess,
  clearRecordsFromEarlierRunOfThisContainer,
  DataDirLeaseError,
  MOVED_FROM_NAME,
} from "../electron/data-dir-lease.mjs";

