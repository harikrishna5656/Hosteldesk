import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  BarChart,
  Bar,
} from "recharts";
import { formatINR } from "@/lib/mockData";

interface DashboardChartsProps {
  revenueChartData: { month: string; revenue: number; expenses: number }[];
  floorData: { floor: string; occupied: number; available: number }[];
}

export default function DashboardCharts({ revenueChartData, floorData }: DashboardChartsProps) {
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 rounded-2xl bg-card border border-border p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-display font-semibold text-foreground">Revenue vs Expenses</h2>
            <p className="text-xs text-muted-foreground">Last 6 months performance</p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-full bg-muted text-foreground font-semibold">Monthly</span>
        </div>
        <div className="h-64 -ml-2">
          <ResponsiveContainer>
            <AreaChart data={revenueChartData}>
              <defs>
                <linearGradient id="rev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0B0B0B" stopOpacity={0.2} />
                  <stop offset="100%" stopColor="#0B0B0B" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="exp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#6B7280" stopOpacity={0.15} />
                  <stop offset="100%" stopColor="#6B7280" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: "1px solid var(--color-border)", background: "var(--color-card)", color: "var(--color-foreground)" }}
                formatter={(v: number) => formatINR(v)}
              />
              <Area type="monotone" dataKey="revenue" stroke="#0B0B0B" strokeWidth={2.5} fill="url(#rev)" />
              <Area type="monotone" dataKey="expenses" stroke="#6B7280" strokeWidth={2} fill="url(#exp)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display font-semibold text-foreground">Occupancy by floor</h2>
        </div>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={floorData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
              <XAxis dataKey="floor" tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "var(--color-muted-foreground)" }} axisLine={false} tickLine={false} />
              <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--color-border)", background: "var(--color-card)", color: "var(--color-foreground)" }} />
              <Bar dataKey="occupied" stackId="a" fill="#0B0B0B" radius={[0, 0, 0, 0]} />
              <Bar dataKey="available" stackId="a" fill="#E5E7EB" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
