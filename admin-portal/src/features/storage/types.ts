export interface MinioStorageObject {
  isImage: boolean;
  key: string;
  lastModified: string | null;
  sizeBytes: number;
  viewUrl: string | null;
}

export interface MinioStorageBucket {
  creationDate: string | null;
  name: string;
  objectCount: number;
  objects: MinioStorageObject[];
  totalSizeBytes: number;
}
