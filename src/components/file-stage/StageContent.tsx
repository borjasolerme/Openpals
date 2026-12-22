import { DocumentFileContent } from "../document-preview/DocumentFilePreview";
import { HtmlFileContent } from "../HtmlFilePreview";
import type { MarkupTarget } from "../ImageMarkup";
import { MarkdownFileContent } from "../MarkdownFilePreview";
import { ImageFileContent } from "./ImageFile";
import { JsonFileContent } from "./JsonFile";
import { MediaFileContent } from "./MediaFile";
import { TextFileContent } from "./TextFile";
import { TableFileContent } from "../TableFilePreview";
import { stageKind, type StagedFile } from "@/lib/file-stage";
import { tableDelimiter } from "@/lib/table-data";

/** The viewer for the open file's kind. */
export function StageContent({ file, markup }: { file: StagedFile; markup: MarkupTarget | null }) {
  const shared = { path: file.path, name: file.name, message: file.message };
  const kind = stageKind(file);
  switch (kind) {
    case null: return null;
    case "html": return <HtmlFileContent {...shared} />;
    case "markdown": return <MarkdownFileContent {...shared} />;
    case "image": return <ImageFileContent {...shared} markup={markup} />;
    case "video": case "audio": return <MediaFileContent {...shared} kind={kind} />;
    case "json": return <JsonFileContent {...shared} />;
    case "text": return <TextFileContent {...shared} />;
    case "table": return <TableFileContent {...shared} delimiter={tableDelimiter(file.name) ?? tableDelimiter(file.path) ?? ","} />;
    default: return <DocumentFileContent {...shared} kind={kind} />;
  }
}
