import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { type Expense, formatINR } from "@/lib/mockData";

const catColor: Record<Expense["category"], string> = {
  Utilities: "var(--color-chart-3)",
  Maintenance: "var(--color-chart-4)",
  Salaries: "var(--color-chart-1)",
  Groceries: "var(--color-chart-2)",
  Other: "var(--color-chart-5)",
};

export default function ExpensesCharts({
  byMonth,
  byCat,
}: {
  byMonth: { month: string; amount: number }[];
  byCat: { name: string; value: number }[];
}) {
  return (
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 rounded-2xl bg-card border border-border p-5">
        <h3 className="font-semibold text-foreground mb-4">Monthly trend</h3>
        <div className="h-64 -ml-2">
          <ResponsiveContainer>
            <BarChart data={byMonth}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#6B7280" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 12, fill: "#6B7280" }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", background: "#FFFFFF", color: "#0B0B0B" }}
                formatter={(v: number) => [formatINR(v), "Expenses"]}
              />
              <Bar dataKey="amount" fill="#0B0B0B" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-2xl bg-card border border-border p-5">
        <h3 className="font-semibold text-foreground mb-4">By category</h3>
        <div className="h-64">
          <ResponsiveContainer>
            <PieChart>
              <Pie data={byCat} dataKey="value" nameKey="name" innerRadius={50} outerRadius={80} paddingAngle={3}>
                {byCat.map((c) => (
                  <Cell key={c.name} fill={catColor[c.name as Expense["category"]]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(v: number) => [formatINR(v), "Total"]}
                contentStyle={{ borderRadius: 12, border: "1px solid #E5E7EB", background: "#FFFFFF", color: "#0B0B0B" }}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
