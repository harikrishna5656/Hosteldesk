import type { Room } from "@/lib/mockData";

export default function RoomsCalendarView({ rooms }: { rooms: Room[] }) {
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return d;
  });

  return (
    <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[720px]">
          <thead className="bg-muted/70">
            <tr>
              <th className="text-left p-3 font-semibold sticky left-0 bg-muted z-10 text-foreground">Room</th>
              {days.map((d) => (
                <th key={d.toISOString()} className="p-2 font-medium text-muted-foreground min-w-[44px]">
                  <div>{d.toLocaleDateString("en-IN", { weekday: "short" })[0]}</div>
                  <div className="text-foreground font-semibold">{d.getDate()}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id} className="border-t border-border">
                <td className="p-3 font-medium sticky left-0 bg-card text-foreground">
                  <div>Room {r.number}</div>
                  <div className="text-[10px] text-muted-foreground">
                    {r.capacity >= 4 ? `${r.capacity}-Sharing` : r.type}
                  </div>
                </td>
                {days.map((_, i) => {
                  const occupied = r.occupied / r.capacity;
                  const cellState = r.status === "maintenance" ? "maint" : occupied >= 1 ? "full" : occupied > 0 ? "partial" : "free";
                  const cls = {
                    free: "bg-emerald-500/15",
                    partial: "bg-blue-500/15",
                    full: "bg-black/10 dark:bg-white/10",
                    maint: "bg-amber-500/20",
                  }[cellState];
                  return <td key={i} className={`p-2 border-l border-border/40 ${cls}`} />;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 p-3.5 border-t border-border text-xs text-muted-foreground">
        <Legend color="bg-emerald-500" label="Available" />
        <Legend color="bg-blue-500" label="Partially occupied" />
        <Legend color="bg-foreground" label="Fully occupied" />
        <Legend color="bg-amber-500" label="Maintenance" />
      </div>
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`w-2.5 h-2.5 rounded-full ${color}`} /> {label}
    </span>
  );
}
