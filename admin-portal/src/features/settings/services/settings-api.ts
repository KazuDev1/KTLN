import { apiRequest } from "@/services/api-client";

export interface SettingsSectionResponse {
  section: string;
  value: Record<string, unknown>;
  updatedAt: string | null;
  updatedBy: string | null;
}

export function getSettingsSection(token: string, section: string) {
  return apiRequest<SettingsSectionResponse>(
    `/api/v1/staff/settings/${encodeURIComponent(section)}`,
    { accessToken: token },
  );
}

export function saveSettingsSection(
  token: string,
  section: string,
  value: Record<string, unknown>,
) {
  return apiRequest<SettingsSectionResponse>(
    `/api/v1/staff/settings/${encodeURIComponent(section)}`,
    {
      method: "PUT",
      accessToken: token,
      body: JSON.stringify({ value }),
    },
  );
}
