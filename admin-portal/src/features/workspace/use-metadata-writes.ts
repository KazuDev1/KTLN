"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { workspaceRequest } from "./workspace-api";

export function useMetadataWrites() {
  const { accessToken } = useAuth();
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    if (accessToken) {
      void workspaceRequest<{ metadataWritesAllowed: boolean }>("acceptance")
        .then((value) => {
          if (active) setAllowed(value.metadataWritesAllowed === true);
        })
        .catch(() => {
          if (active) setAllowed(false);
        });
    }
    return () => {
      active = false;
    };
  }, [accessToken]);
  return !!accessToken && allowed;
}
