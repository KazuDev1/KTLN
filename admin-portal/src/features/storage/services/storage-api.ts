import { apiRequest } from "@/services/api-client";
import type { MinioStorageBucket } from "../types";

export function getMinioBuckets(token: string) {
  return apiRequest<MinioStorageBucket[]>("/api/v1/staff/storage", {
    accessToken: token,
  });
}
