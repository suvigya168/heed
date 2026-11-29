import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, api, type SelfUser } from "../api/client";
import { forgetPushOnLogout } from "../lib/push";
import { t } from "../i18n";

type AuthState =
  | { status: "loading" }
  | { status: "signedOut" }
  | { status: "error"; message: string }
  | { status: "signedIn"; user: SelfUser; needsProfile: boolean };

interface AuthApi {
  state: AuthState;
  user: SelfUser | null;
  refresh(): Promise<void>;
  setSignedIn(user: SelfUser, needsProfile: boolean): void;
  logout(): Promise<void>;
  deleteAccount(): Promise<void>;
}

const Ctx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: "loading" });

  const refresh = useCallback(async () => {
    try {
      const me = await api<{ user: SelfUser; needsProfile: boolean }>("/me");
      setState({ status: "signedIn", user: me.user, needsProfile: me.needsProfile });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setState({ status: "signedOut" });
      else setState({ status: "error", message: err instanceof Error ? err.message : t("common.somethingWrong") });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthApi>(
    () => ({
      state,
      user: state.status === "signedIn" ? state.user : null,
      refresh,
      setSignedIn: (user, needsProfile) => setState({ status: "signedIn", user, needsProfile }),
      async logout() {
        await forgetPushOnLogout();
        await api("/auth/logout", { method: "POST" });
        setState({ status: "signedOut" });
      },
      async deleteAccount() {
        await api("/me", { method: "DELETE", body: { confirm: true } });
        setState({ status: "signedOut" });
      },
    }),
    [state, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth outside AuthProvider");
  return v;
}
