import { convertDocx } from "./docx-convert";
import { serveDocumentJob } from "./document-preview";

serveDocumentJob(self, convertDocx);
