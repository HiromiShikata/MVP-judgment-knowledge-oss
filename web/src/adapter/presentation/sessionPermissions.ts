import { createContext, useContext } from "react";

export const SessionPermissionsContext = createContext<readonly string[]>([]);

export const useCanManageContract = (): boolean =>
  useContext(SessionPermissionsContext).includes("manageSubscription");
