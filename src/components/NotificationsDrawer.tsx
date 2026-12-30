import { Bell, CheckCheck, Trash2, X } from 'lucide-react';
import React, { useState } from 'react';
import {
  deleteNotificationDoc,
  markAllNotificationsReadDoc,
  markNotificationReadDoc,
} from '../services/firestoreService';
import type { AppNotification, TribesWorkspaceTab } from '../types/karvaan';

interface NotificationsDrawerProps {
  open: boolean;
  notifications: AppNotification[];
  onClose: () => void;
  onNavigateFromNotification: (
    targetTab: TribesWorkspaceTab,
    relatedId?: string
  ) => void;
}

export const NotificationsDrawer: React.FC<NotificationsDrawerProps> = ({
  open,
  notifications,
  onClose,
  onNavigateFromNotification,
}) => {
  const [busyAll, setBusyAll] = useState(false);

  if (!open) return null;

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAll = async () => {
    if (unreadCount === 0 || busyAll) return;
    setBusyAll(true);
    try {
      await markAllNotificationsReadDoc(notifications);
    } finally {
      setBusyAll(false);
    }
  };

  const handleSelectItem = async (item: AppNotification) => {
    if (!item.read) {
      void markNotificationReadDoc(item.id).catch(() => {});
    }
    onClose();
    onNavigateFromNotification(item.targetTab, item.relatedId);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-end p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Karvaan Notifications"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#fef8f4] w-full max-w-md h-full sm:h-[85vh] sm:rounded-3xl shadow-2xl border border-[#e0c0b1]/45 flex flex-col overflow-hidden">
        <div className="px-5 py-4 bg-white border-b border-[#e0c0b1]/35 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bell size={18} className="text-[#ff7a1a]" />
            <h2 className="font-display text-lg font-bold text-[#1d1b19]">
              Notifications
            </h2>
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-[#ff7a1a] text-white text-[11px] font-bold tabular-nums">
                {unreadCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {unreadCount > 0 && (
              <button
                type="button"
                disabled={busyAll}
                onClick={() => void handleMarkAll()}
                className="h-9 px-3 rounded-full bg-[#f9f2ef] hover:bg-[#ffdbca] text-[#773300] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <CheckCheck size={13} />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close notifications"
              onClick={onClose}
              className="w-10 h-10 rounded-full bg-[#f9f2ef] text-[#584236] inline-flex items-center justify-center cursor-pointer"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notifications.length === 0 ? (
            <div className="rounded-2xl bg-white p-8 border border-[#e0c0b1]/30 text-center space-y-2 mt-6">
              <Bell size={24} className="mx-auto text-[#9c4500]" />
              <p className="text-sm font-semibold text-[#1d1b19]">
                You’re all caught up
              </p>
              <p className="text-xs text-[#584236]">
                Trip Pod suggestions, buddy match requests, and meetup RSVPs appear here in real time.
              </p>
            </div>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl p-3.5 border flex items-start justify-between gap-2 transition-colors ${
                  item.read
                    ? 'bg-white border-[#e0c0b1]/30'
                    : 'bg-[#fff5ed] border-[#ff7a1a]/45'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void handleSelectItem(item)}
                  className="flex-1 text-left min-w-0 space-y-1 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {!item.read && (
                      <span
                        aria-label="Unread"
                        className="w-2 h-2 rounded-full bg-[#ff7a1a] shrink-0"
                      />
                    )}
                    <p className="text-xs font-bold text-[#1d1b19] truncate">
                      {item.title}
                    </p>
                  </div>
                  <p className="text-xs text-[#584236] leading-relaxed">
                    {item.body}
                  </p>
                  <p className="text-[10px] text-[#8c7264]">
                    {item.createdAtMillis > 0
                      ? new Date(item.createdAtMillis).toLocaleString('en-IN', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Just now'}
                  </p>
                </button>
                <button
                  type="button"
                  aria-label="Delete notification"
                  onClick={() => {
                    void deleteNotificationDoc(item.id).catch(() => {});
                  }}
                  className="w-8 h-8 rounded-full text-[#8c7264] hover:text-[#ba1a1a] hover:bg-[#ffdad6]/50 inline-flex items-center justify-center cursor-pointer shrink-0"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
