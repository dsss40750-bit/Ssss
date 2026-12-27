import JSZip from 'jszip';
import type { Annotation, DocumentMeta, Flashcard, Subject, TaskItem } from '../contract/types.ts';
import { getPdfBytes } from './db.ts';
import { exportAnnotatedPdf } from './pdfEngine.ts';

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportAnnotationsToMarkdown(doc: DocumentMeta, annotations: Annotation[]): string {
  const active = annotations
    .filter((a) => !a.deletedAt && a.documentId === doc.id)
    .sort((a, b) => a.page - b.page);

  const lines: string[] = [
    `# ${doc.name}`,
    '',
    `- إجمالي الصفحات: ${doc.pageCount}`,
    `- عدد التعليقات: ${active.length}`,
    '',
  ];

  for (const ann of active) {
    lines.push(`## صفحة ${ann.page} — [${ann.kind}] ${ann.title || ''}`.trim());
    if (ann.selectedText) {
      lines.push(`> ${ann.selectedText}`);
    }
    if (ann.body) {
      lines.push(ann.body);
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function exportAnnotationsToJson(doc: DocumentMeta, annotations: Annotation[]): string {
  const active = annotations.filter((a) => !a.deletedAt && a.documentId === doc.id);
  return JSON.stringify(
    {
      document: { id: doc.id, name: doc.name, contentHash: doc.contentHash, pageCount: doc.pageCount },
      annotations: active,
    },
    null,
    2
  );
}

export async function exportAnnotatedPdfDownload(doc: DocumentMeta, annotations: Annotation[]): Promise<void> {
  const bytes = await getPdfBytes(doc.contentHash);
  if (!bytes) {
    throw new Error('لم يتم العثور على بايتات الملف محليًا.');
  }
  const annotated = await exportAnnotatedPdf(bytes, annotations);
  const blob = new Blob([annotated.buffer as ArrayBuffer], { type: 'application/pdf' });
  const base = doc.name.replace(/\.pdf$/i, '');
  downloadBlob(blob, `${base}_annotated.pdf`);
}

/**
 * SH-17: Export a subject as a ZIP archive containing JSON metadata and attached PDF files.
 */
export async function exportSubjectZip(params: {
  subject: Subject;
  documents: DocumentMeta[];
  tasks: TaskItem[];
  flashcards: Flashcard[];
}): Promise<void> {
  const zip = new JSZip();
  const { subject, documents, tasks, flashcards } = params;
  const subDocs = documents.filter((d) => !d.deletedAt && d.subjectId === subject.id);
  const subTasks = tasks.filter((t) => !t.deletedAt && t.subjectId === subject.id);
  const subCards = flashcards.filter((c) => !c.deletedAt && c.subjectId === subject.id);

  zip.file(
    'subject.json',
    JSON.stringify({ subject, documents: subDocs, tasks: subTasks, flashcards: subCards }, null, 2)
  );

  const filesFolder = zip.folder('files');
  for (const doc of subDocs) {
    const bytes = await getPdfBytes(doc.contentHash);
    if (bytes && filesFolder) {
      filesFolder.file(doc.name, bytes);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${subject.name.replace(/\s+/g, '_')}_smax.zip`);
}
