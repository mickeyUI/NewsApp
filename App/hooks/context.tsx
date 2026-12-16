import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import {
  AppNotification,
  getUnreadNotificationCount,
} from "./notificationsStorage";

type NotificationContextType = {
  pendingPostId: string | null;
  setPendingPostId: (id: string | null) => void;
  pendingEmailLinkUrl: string | null;
  setPendingEmailLinkUrl: (url: string | null) => void;
  unreadCount: number;
  refreshUnreadCount: () => Promise<void>;
  foregroundBanner: AppNotification | null;
  setForegroundBanner: (item: AppNotification | null) => void;
};

const NotificationContext = createContext<NotificationContextType | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const [pendingPostId, setPendingPostId] = useState<string | null>(null);
  const [pendingEmailLinkUrl, setPendingEmailLinkUrl] = useState<string | null>(
    null,
  );
  const [unreadCount, setUnreadCount] = useState(0);
  const [foregroundBanner, setForegroundBanner] =
    useState<AppNotification | null>(null);

  const refreshUnreadCount = useCallback(async () => {
    const count = await getUnreadNotificationCount();
    setUnreadCount(count);
  }, []);

  useEffect(() => {
    void refreshUnreadCount();
  }, [refreshUnreadCount]);

  return (
    <NotificationContext.Provider
      value={{
        pendingPostId,
        setPendingPostId,
        pendingEmailLinkUrl,
        setPendingEmailLinkUrl,
        unreadCount,
        refreshUnreadCount,
        foregroundBanner,
        setForegroundBanner,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function getContext() {
  const context = useContext(NotificationContext);

  if (!context) {
    throw new Error("useNotification must be used inside NotificationProvider");
  }

  return context;
}
