import { useState } from "react";
import { Search, Phone } from "lucide-react";
import type { User } from "../types";
import { Avatar } from "./Avatar";
import { useWebRTC } from "../context/WebRTCContext";

interface MembersSidebarProps {
  members: User[];
  title?: string;
}

export function MembersSidebar({ members, title = "Üyeler" }: MembersSidebarProps) {
  const [search, setSearch] = useState("");
  const filtered = members.filter((m) => 
    m.name.toLowerCase().includes(search.toLowerCase()) ||
    m.username?.toLowerCase().includes(search.toLowerCase())
  );
  const online = filtered.filter((m) => m.status === "online" || m.status === "idle");
  const offline = filtered.filter((m) => m.status === "offline" || m.status === "dnd");

  return (
    <aside className="hiqu-sidebar flex w-60 shrink-0 flex-col">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-hiqu-border/60 px-4 shadow-sm">
        <span className="font-semibold">{title}</span>
        <div className="relative">
          <Search className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-hiqu-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Üyelerde ara"
            className="w-32 rounded bg-hiqu-elevated px-2 py-1 pl-6 text-xs text-hiqu-text outline-none focus:ring-1 focus:ring-hiqu-accent/50"
          />
        </div>
      </header>
      <div className="flex-1 overflow-y-auto p-3">
        {online.length > 0 && (
          <>
            <p className="mb-2 text-xs font-semibold uppercase text-hiqu-muted">
              Çevrimiçi — {online.length}
            </p>
            {online.map((m) => (
              <MemberRow key={m.id} user={m} />
            ))}
          </>
        )}
        {offline.length > 0 && (
          <>
            <p className="mb-2 mt-4 text-xs font-semibold uppercase text-hiqu-muted">
              Çevrimdışı — {offline.length}
            </p>
            {offline.map((m) => (
              <MemberRow key={m.id} user={m} />
            ))}
          </>
        )}
        {filtered.length === 0 && (
          <p className="text-center text-sm text-hiqu-muted">Üye bulunamadı.</p>
        )}
      </div>
    </aside>
  );
}

function MemberRow({ user }: { user: User }) {
  const { startCall } = useWebRTC();
  const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');

  const handleCall = () => {
    if (user.id !== currentUser.id) {
      startCall(user.id);
    }
  };

  return (
    <div className="mb-1 flex items-center gap-2 rounded px-2 py-1.5 hover:bg-hiqu-elevated">
      <Avatar src={user.avatar} alt={user.name} size="sm" status={user.status} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user.name}</p>
        {user.statusText && (
          <p className="truncate text-xs text-hiqu-muted">{user.statusText}</p>
        )}
      </div>
      {user.id !== currentUser.id && (
        <button
          onClick={handleCall}
          className="flex size-8 items-center justify-center rounded-full bg-hiqu-panel text-hiqu-muted transition-transform hover:scale-110 hover:bg-hiqu-accent hover:text-white"
          title="Sesli arama"
        >
          <Phone className="size-4" />
        </button>
      )}
    </div>
  );
}
