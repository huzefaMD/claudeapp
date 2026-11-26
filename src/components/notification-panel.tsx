import Link from "next/link";
import { getRecentNotifications } from "@/lib/notifications";
import { markAllNotificationsRead } from "@/lib/notification-actions";
import { fmtDateTime } from "@/lib/format";

export async function NotificationPanel({ userId }: { userId: string }) {
  const { items, unread } = await getRecentNotifications(userId);
  return (
    <section aria-labelledby="notif-h" className="space-y-3 rounded-xl border border-black/10 bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 id="notif-h" className="font-semibold">Notifications {unread > 0 && <span className="ml-1 rounded-full bg-brand px-2 py-0.5 text-xs text-white">{unread}</span>}</h2>
        {unread > 0 && (
          <form action={markAllNotificationsRead}>
            <button className="text-sm text-brand-600 hover:underline">Mark all read</button>
          </form>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-foreground/70">No notifications yet.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {items.map((n) => (
            <li key={n.id} className={n.readAt ? "text-foreground/70" : "font-medium"}>
              {n.link ? <Link href={n.link} className="hover:underline">{n.message}</Link> : n.message}
              <span className="ml-2 text-xs text-foreground/70">{fmtDateTime(n.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
