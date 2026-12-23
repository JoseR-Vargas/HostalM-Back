/**
 * Fields of a multer memory-storage file. With no `storage` and no `dest`
 * option multer keeps the upload in memory (`buffer`).
 */
export interface MemoryUploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}
