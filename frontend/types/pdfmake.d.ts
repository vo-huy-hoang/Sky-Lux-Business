declare module 'pdfmake/build/pdfmake' {
  interface PdfDocument {
    getBlob(): Promise<Blob>;
  }

  interface PdfMakeBrowser {
    addVirtualFileSystem(files: Record<string, string>): void;
    createPdf(definition: unknown): PdfDocument;
  }

  const pdfMake: PdfMakeBrowser;
  export default pdfMake;
}

declare module 'pdfmake/build/vfs_fonts' {
  const virtualFileSystem: Record<string, string>;
  export default virtualFileSystem;
}
