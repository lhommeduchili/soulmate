import { useSpotifyAuthContext } from "../context/SpotifyAuthContext";
import { LoginButton } from "../components/LoginButton";
import { Navigate } from "react-router-dom";
import { useI18n } from "../context/I18nContext";

export function LoginPage() {
  const { isAuthenticated, login } = useSpotifyAuthContext();
  const { t } = useI18n();

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="flex flex-col items-center justify-center h-full space-y-8">
      <div aria-hidden="true" className="flex flex-col items-center gap-2">
        <span className="contour-seal px-2 py-0.5 text-[11px] text-soul-cyan tracking-[0.25em]">
          電脳茶樓 ✥ 魂侶
        </span>
        <span className="contour-hero text-4xl lowercase">soulmate</span>
      </div>
      <LoginButton onClick={login} />
      <div className="text-app-text-dim font-mono text-sm lowercase">
        {t("login.connectPrompt")}
      </div>
    </div>
  );
}
