import { useRouterState } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";

export function SectionHeaderSkeleton({ withAction = true }: { withAction?: boolean }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
      <div className="space-y-2">
        <Skeleton className="h-8 w-48 rounded-lg" />
        <Skeleton className="h-4 w-72 rounded-md" />
      </div>
      {withAction && <Skeleton className="h-10 w-36 rounded-xl shrink-0" />}
    </div>
  );
}

export function StatCardSkeleton() {
  return (
    <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
      <div className="flex items-start justify-between">
        <Skeleton className="w-10 h-10 rounded-xl" />
        <Skeleton className="w-12 h-5 rounded-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-8 w-20 rounded-lg" />
        <Skeleton className="h-3 w-28" />
      </div>
    </div>
  );
}

export function ChartCardSkeleton({ heightClass = "h-64" }: { heightClass?: string }) {
  return (
    <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-3 w-32" />
        </div>
        <Skeleton className="h-7 w-20 rounded-full" />
      </div>
      <div className={`${heightClass} flex items-end gap-3 pt-4`}>
        <Skeleton className="flex-1 h-[45%] rounded-t-lg" />
        <Skeleton className="flex-1 h-[70%] rounded-t-lg" />
        <Skeleton className="flex-1 h-[55%] rounded-t-lg" />
        <Skeleton className="flex-1 h-[85%] rounded-t-lg" />
        <Skeleton className="flex-1 h-[62%] rounded-t-lg" />
        <Skeleton className="flex-1 h-[90%] rounded-t-lg" />
      </div>
    </div>
  );
}

export function BranchCardSkeleton() {
  return (
    <div className="rounded-xl border border-border p-4 bg-background/50 space-y-4">
      <div className="flex items-center justify-between">
        <Skeleton className="h-5 w-16 rounded-full" />
        <Skeleton className="h-4 w-14" />
      </div>
      <div className="space-y-1.5">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3.5 w-24" />
      </div>
      <div className="space-y-2 pt-2">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-2 w-full rounded-full" />
        <div className="flex justify-between pt-1">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-8" />
        </div>
      </div>
      <Skeleton className="h-9 w-full rounded-lg" />
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      {/* Hero Banner Skeleton */}
      <div className="rounded-2xl bg-[#0B0B0B] p-6 lg:p-8 border border-[#1F1F1F] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Skeleton className="h-3.5 w-36 bg-white/10" />
          <Skeleton className="h-7 w-52 rounded-full bg-white/10" />
        </div>
        <Skeleton className="h-8 w-80 max-w-full bg-white/15 rounded-lg" />
        <div className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl bg-[#141414] border border-[#222222] p-3.5 lg:p-4 space-y-2">
              <Skeleton className="h-3 w-20 bg-white/10" />
              <Skeleton className="h-7 w-24 bg-white/15 rounded-md" />
              <Skeleton className="h-3 w-16 bg-white/10" />
            </div>
          ))}
        </div>
      </div>

      {/* KPI Stat Cards Skeleton */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>

      {/* Charts Skeleton */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCardSkeleton />
        </div>
        <ChartCardSkeleton />
      </div>

      {/* Alerts & Payments Skeleton */}
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-2xl bg-card border border-border p-5 space-y-3">
          <SectionHeaderSkeleton withAction={false} />
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 p-3 rounded-xl">
              <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
        <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
          <Skeleton className="h-5 w-36" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="w-9 h-9 rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-4 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function RoomCardSkeleton() {
  return (
    <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
      <div className="flex items-start justify-between">
        <Skeleton className="w-10 h-10 rounded-xl" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3.5 w-12" />
        </div>
        <Skeleton className="h-3.5 w-40" />
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Skeleton className="h-14 rounded-xl" />
        <Skeleton className="h-14 rounded-xl" />
      </div>
      <div className="space-y-1.5">
        <Skeleton className="h-1.5 w-full rounded-full" />
        <div className="flex justify-between">
          <Skeleton className="h-2.5 w-20" />
          <Skeleton className="h-2.5 w-10" />
        </div>
      </div>
      <div className="pt-3 border-t border-border flex gap-2">
        <Skeleton className="h-8 flex-1 rounded-xl" />
        <Skeleton className="h-8 w-10 rounded-xl" />
      </div>
    </div>
  );
}

export function RoomsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 animate-in fade-in duration-150">
      {Array.from({ length: count }).map((_, i) => (
        <RoomCardSkeleton key={i} />
      ))}
    </div>
  );
}

export function CalendarSkeleton() {
  return (
    <div className="rounded-2xl bg-card border border-border overflow-hidden shadow-sm animate-in fade-in duration-150">
      <div className="p-4 space-y-3">
        <div className="flex gap-2">
          <Skeleton className="h-8 w-28" />
          {Array.from({ length: 10 }).map((_, i) => (
            <Skeleton key={i} className="h-8 flex-1" />
          ))}
        </div>
        {Array.from({ length: 5 }).map((_, r) => (
          <div key={r} className="flex gap-2">
            <Skeleton className="h-10 w-28" />
            {Array.from({ length: 10 }).map((_, c) => (
              <Skeleton key={c} className="h-10 flex-1" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function RoomsSkeleton() {
  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      <SectionHeaderSkeleton />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-7 w-20 rounded-full" />
          ))}
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-36 rounded-xl" />
          <Skeleton className="h-8 w-28 rounded-xl" />
        </div>
      </div>
      <RoomsGridSkeleton count={8} />
    </div>
  );
}

export function TenantCardSkeleton() {
  return (
    <div className="rounded-2xl bg-card border border-border p-5 space-y-4">
      <div className="flex items-start gap-3">
        <Skeleton className="w-11 h-11 rounded-xl shrink-0" />
        <div className="flex-1 space-y-1.5">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3.5 w-24" />
        </div>
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3.5 w-44" />
        <Skeleton className="h-3.5 w-36" />
      </div>
      <div className="pt-3 border-t border-dashed border-border space-y-2">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
        </div>
        <Skeleton className="h-8 w-full rounded-lg" />
      </div>
      <div className="pt-3 border-t border-border space-y-2.5">
        <div className="flex justify-between items-center">
          <div className="space-y-1">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-3 w-20" />
          </div>
          <Skeleton className="h-7 w-24 rounded-lg" />
        </div>
        <div className="flex gap-1.5">
          <Skeleton className="h-8 flex-1 rounded-xl" />
          <Skeleton className="h-8 flex-1 rounded-xl" />
          <Skeleton className="h-8 w-9 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function TenantsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 animate-in fade-in duration-150">
      {Array.from({ length: count }).map((_, i) => (
        <TenantCardSkeleton key={i} />
      ))}
    </div>
  );
}

export function TenantsSkeleton() {
  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      <SectionHeaderSkeleton withAction={false} />
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <Skeleton className="h-10 w-full max-w-sm rounded-xl" />
        <div className="flex gap-2">
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-32 rounded-xl" />
        </div>
      </div>
      <TenantsGridSkeleton count={6} />
    </div>
  );
}

export function PaymentRowSkeleton() {
  return (
    <div className="flex items-center gap-3 p-4">
      <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
      <div className="flex-1 space-y-1.5">
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-14 rounded-full" />
        </div>
        <Skeleton className="h-3 w-48" />
      </div>
      <Skeleton className="h-4 w-16" />
      <Skeleton className="h-7 w-16 rounded-lg hidden sm:block ml-2" />
    </div>
  );
}

export function PaymentsListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="divide-y divide-border animate-in fade-in duration-150">
      {Array.from({ length: count }).map((_, i) => (
        <PaymentRowSkeleton key={i} />
      ))}
    </div>
  );
}

export function PaymentsSkeleton() {
  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      <SectionHeaderSkeleton />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <StatCardSkeleton key={i} />
        ))}
      </div>
      <ChartCardSkeleton heightClass="h-72" />
      <div className="rounded-2xl bg-card border border-border overflow-hidden">
        <div className="p-4 border-b border-border">
          <Skeleton className="h-4 w-32" />
        </div>
        <PaymentsListSkeleton count={5} />
      </div>
    </div>
  );
}

export function ExpenseRowSkeleton() {
  return (
    <div className="flex items-center gap-3 p-4">
      <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-44" />
        <Skeleton className="h-3 w-32" />
      </div>
      <Skeleton className="h-4 w-16" />
    </div>
  );
}

export function ExpensesListSkeleton({ count = 5 }: { count?: number }) {
  return (
    <div className="divide-y divide-border animate-in fade-in duration-150">
      {Array.from({ length: count }).map((_, i) => (
        <ExpenseRowSkeleton key={i} />
      ))}
    </div>
  );
}

export function ExpensesSkeleton() {
  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      <SectionHeaderSkeleton />
      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2">
          <ChartCardSkeleton />
        </div>
        <ChartCardSkeleton />
      </div>
      <div className="rounded-2xl bg-card border border-border overflow-hidden">
        <div className="p-4 border-b border-border flex justify-between items-center">
          <Skeleton className="h-4 w-28" />
          <div className="flex gap-1.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-7 w-16 rounded-xl" />
            ))}
          </div>
        </div>
        <ExpensesListSkeleton count={5} />
      </div>
    </div>
  );
}

export function NotificationsListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="divide-y divide-border animate-in fade-in duration-150">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-start gap-3 p-4">
          <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-64" />
            <Skeleton className="h-2.5 w-20" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationsSkeleton() {
  return (
    <div className="space-y-5 max-w-3xl mx-auto animate-in fade-in duration-150">
      <SectionHeaderSkeleton />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-16 rounded-xl" />
        <Skeleton className="h-8 w-20 rounded-xl" />
      </div>
      <div className="rounded-2xl bg-card border border-border overflow-hidden">
        <NotificationsListSkeleton />
      </div>
    </div>
  );
}

export function AuthFormSkeleton() {
  return (
    <div className="w-full max-w-sm space-y-8 animate-in fade-in duration-150">
      <div className="flex justify-center">
        <Skeleton className="h-11 w-48 rounded-xl" />
      </div>
      <div className="rounded-2xl bg-card border border-border p-6 sm:p-8 space-y-5">
        <div className="space-y-2 flex flex-col items-center">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3.5 w-52" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-11 w-full rounded-xl" />
          <Skeleton className="h-10 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function ModalSkeleton() {
  return (
    <div className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm p-4 sm:p-6 flex items-center justify-center animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-border pb-4">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-3 w-56" />
          </div>
          <Skeleton className="h-8 w-8 rounded-lg" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-11 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-11 rounded-xl" />
            <Skeleton className="h-11 rounded-xl" />
          </div>
          <Skeleton className="h-11 w-full rounded-xl" />
        </div>
        <div className="flex justify-end gap-2 pt-3 border-t border-border">
          <Skeleton className="h-10 w-24 rounded-xl" />
          <Skeleton className="h-10 w-32 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function AppShellSkeleton() {
  return (
    <div className="min-h-screen flex bg-background text-foreground">
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-[#1F1F1F] bg-[#0B0B0B] p-5 space-y-6">
        <Skeleton className="h-10 w-44 rounded-xl bg-white/10" />
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-xl bg-white/10" />
          ))}
        </div>
      </aside>
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-border px-4 lg:px-8 flex items-center justify-between">
          <Skeleton className="h-7 w-36 rounded-lg" />
          <Skeleton className="h-10 w-56 rounded-xl hidden md:block" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-8 w-28 rounded-full" />
          </div>
        </header>
        <main className="flex-1 px-4 lg:px-8 py-6 max-w-7xl w-full mx-auto">
          <DashboardSkeleton />
        </main>
      </div>
    </div>
  );
}

export function RoutePendingSkeleton() {
  const path = useRouterState({ select: (s) => s.location.pathname });

  if (path === "/rooms") return <RoomsSkeleton />;
  if (path === "/tenants") return <TenantsSkeleton />;
  if (path === "/payments") return <PaymentsSkeleton />;
  if (path === "/expenses") return <ExpensesSkeleton />;
  if (path === "/notifications") return <NotificationsSkeleton />;
  if (path === "/login" || path === "/signup") return <AuthFormSkeleton />;
  return <DashboardSkeleton />;
}
