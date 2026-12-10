"use client";

import { DocumentCard } from "@/components/documents/document-card";
import { UploadDocumentDialog } from "@/components/documents/upload-document-dialog";
import { PageHeader, PagePanel } from "@/components/layout/page-header";
import { type Document, type DocumentFileType, useDocuments } from "@/hooks/use-documents";
import { getErrorMessage } from "@/lib/errors";
import { Button } from "@propninja/ui/button";
import { Input } from "@propninja/ui/input";
import { AlertCircle } from "lucide-react";
import { useMemo, useState } from "react";

type DocumentsLibraryProps = {
  projectId?: string;
  compact?: boolean;
  onShare?: (document: Document) => void;
};

export function DocumentsLibrary({ projectId, compact, onShare }: DocumentsLibraryProps) {
  const [uploadOpen, setUploadOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [fileType, setFileType] = useState<DocumentFileType | "">("");

  const params = useMemo(
    () => ({
      projectId,
      fileType: fileType || undefined,
      search: search || undefined,
    }),
    [projectId, fileType, search],
  );

  const { data, isLoading, isError, error, refetch } = useDocuments(params);
  const items = data?.items ?? [];

  return (
    <div className="space-y-4">
      {!compact ? (
        <PageHeader
          title="Documents"
          description="Brochures, floor plans, and property videos for sharing with leads"
          actions={<Button onClick={() => setUploadOpen(true)}>Upload document</Button>}
        />
      ) : (
        <div className="flex justify-end">
          <Button size="sm" onClick={() => setUploadOpen(true)}>
            Upload to project
          </Button>
        </div>
      )}

      <PagePanel title="Filters">
        <div className="flex flex-wrap gap-3">
          <Input
            placeholder="Search documents…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-xs"
          />
          <select
            className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
            value={fileType}
            onChange={(e) => setFileType(e.target.value as DocumentFileType | "")}
          >
            <option value="">All types</option>
            <option value="pdf">PDF</option>
            <option value="image">Images</option>
            <option value="other">Video / other</option>
          </select>
        </div>
      </PagePanel>

      <PagePanel title="Library">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading documents…</p>
        ) : isError ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border p-10 text-center">
            <AlertCircle className="h-8 w-8 text-destructive" aria-hidden />
            <p className="text-sm text-muted-foreground">
              {getErrorMessage(error, "Could not load documents")}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No documents yet.</p>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((doc) => (
              <DocumentCard key={doc.id} document={doc} onShare={onShare} showDelete />
            ))}
          </div>
        )}
      </PagePanel>

      <UploadDocumentDialog open={uploadOpen} onOpenChange={setUploadOpen} projectId={projectId} />
    </div>
  );
}
