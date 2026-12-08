import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Bell } from "lucide-react";
import { useAuth } from "../app/AuthContext";
import { useData } from "../app/DataContext";
import { notificationLink } from "../admin/notificationLinks";
import { isNotificationForUser } from "../services/localStore";
import { formatDateTime } from "../utils/format";

const SHOWN = 8;

export default function NotificationBell() {
  const { currentUser } = useAuth();
  const { notifications, actions } = useData();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();

  const visible = useMemo(() => {
    if (!currentUser) return [];
    return notifications.filter((notification) => isNotificationForUser(notification, currentUser));
  }, [notifications, currentUser]);

  const isUnread = (notification) => !(notification.readBy || []).includes(currentUser?.id);
  const unreadCount = visible.filter(isUnread).length;

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = (notification) => {
    if (isUnread(notification)) actions.markNotificationRead(notification.id, currentUser.id);
    const to = notificationLink(notification);
    if (to) {
      setOpen(false);
      navigate(to);
    }
  };

  const recent = visible.slice(0, SHOWN);

  return (
    <div className="adm-more adm-bell" ref={containerRef}>
      <button
        type="button"
        ref={buttonRef}
        className="adm-btn adm-btn--ghost adm-btn--icon"
        aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell />
        {unreadCount > 0 && (
          <span className="adm-bell__count" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="adm-popover" id={panelId} role="dialog" aria-label="Notifications">
          <div className="adm-popover__header">
            <strong>Notifications</strong>
            <button
              type="button"
              className="adm-btn adm-btn--ghost adm-btn--small"
              disabled={unreadCount === 0}
              onClick={() => actions.markAllNotificationsRead(currentUser)}
            >
              Mark all read
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="adm-popover__empty">No notifications yet.</p>
          ) : (
            <ul className="adm-popover__list">
              {recent.map((notification) => {
                const unread = isUnread(notification);
                const to = notificationLink(notification);
                return (
                  <li key={notification.id}>
                    <button
                      type="button"
                      className={`adm-popover__item${unread ? " is-unread" : ""}`}
                      onClick={() => openItem(notification)}
                    >
                      <span className="adm-popover__dot" aria-hidden="true" />
                      <span className="adm-popover__title">
                        {notification.title}
                        {unread ? <span className="adm-sr-only"> (unread)</span> : null}
                      </span>
                      <span className="adm-popover__message">{notification.message}</span>
                      <span className="adm-popover__meta">
                        {formatDateTime(notification.createdAt)}
                        {to ? (
                          <>
                            <span aria-hidden="true">·</span> Open <ArrowRight />
                          </>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {visible.length > SHOWN ? (
            <p className="adm-popover__foot">
              Showing the latest {SHOWN} of {visible.length}.
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
