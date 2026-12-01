import { serveDocumentJob } from "./document-preview";
import { readWorkbook } from "./workbook";

serveDocumentJob(self, readWorkbook);
