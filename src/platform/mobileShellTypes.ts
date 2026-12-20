import type { ReactNode } from "react";

export interface MobileActionSheetItem {
  id: string;
  label: string;
  icon: ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export interface MobileActionSheetState {
  title: string;
  subtitle: string;
  artworkUrl?: string | null;
  isFolder?: boolean;
  actions: MobileActionSheetItem[];
}
