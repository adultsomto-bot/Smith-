import { createContext, useContext } from "react";

/** Extra account-menu actions, passed down through context so the sidebar needs no new props. */
export type MenuExtras = {
  onTour: () => void;
  dataSaver: boolean;
  onToggleDataSaver: () => void;
  syncEnabled: boolean;
  syncBusy: boolean;
  onToggleSync: () => void;
  onStartCall?: () => void;
};

export const MenuExtrasContext = createContext<MenuExtras | null>(null);

export const useMenuExtras = () => useContext(MenuExtrasContext);

