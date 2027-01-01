import { Button } from "../../../../adapter/presentation/ui";

export function SessionLogoutButton({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="session-logout">
      <Button type="button" onClick={onLogout}>
        ログアウト
      </Button>
    </div>
  );
}
