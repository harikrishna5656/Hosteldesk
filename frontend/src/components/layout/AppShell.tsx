import { Link, Outlet, useRouterState, useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, BedDouble, Users, Wallet, Receipt, Bell, CreditCard, UserCog, Moon, Sun, Menu, X, LogOut, Play, BookOpen, Headset, Sparkles, ArrowRight } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Toaster } from "sonner";
import { useAuth } from "@/lib/auth";
import { useHostel } from "@/lib/hostelContext";
import { usePlan } from "@/hooks/usePlan";
import { getTenantCycleInfo } from "@/lib/rentCycle";
import { HostelSwitcher } from "./HostelSwitcher";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { AppShellSkeleton, AuthFormSkeleton, RoutePendingSkeleton } from "@/components/ui-kit/PageSkeletons";
import { useSectionTransition } from "@/hooks/use-section-transition";

const UpgradeModal = lazy(() =>
  import("@/components/dialogs/UpgradeModal").then((m) => ({ default: m.UpgradeModal }))
);
const ProfileDialog = lazy(() =>
  import("@/components/dialogs/ProfileDialog").then((m) => ({ default: m.ProfileDialog }))
);
const SplashScreen = lazy(() =>
  import("@/components/brand/SplashScreen").then((m) => ({ default: m.SplashScreen }))
);


const ownerNav = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/rooms", label: "Rooms", icon: BedDouble },
  { to: "/tenants", label: "Tenants", icon: Users },
  { to: "/payments", label: "Payments", icon: Wallet },
  { to: "/expenses", label: "Expenses", icon: Receipt },
  { to: "/notifications", label: "Alerts", icon: Bell },
  { to: "/staff", label: "Staff", icon: UserCog },
  { to: "/billing", label: "Billing", icon: CreditCard },
] as const;

const staffNav = [
  { to: "/rooms", label: "Rooms", icon: BedDouble },
  { to: "/tenants", label: "Tenants", icon: Users },
] as const;

const helpNav = [
  { to: "/getting-started", label: "Getting Started", icon: Play },
  { to: "/how-to-guides", label: "How-to Guides", icon: BookOpen },
  { to: "/contact-us", label: "Contact Us", icon: Headset },
] as const;

const STAFF_ALLOWED_PATHS = new Set(["/rooms", "/tenants", "/how-to-guides", "/contact-us", "/login", "/signup", "/pricing"]);

function useDarkMode() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const stored = typeof window !== "undefined" ? localStorage.getItem("theme") : null;
    const prefers = typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    const isDark = stored ? stored === "dark" : !!prefers;
    setDark(isDark);
    document.documentElement.classList.toggle("dark", isDark);
  }, []);
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
  };
  return { dark, toggle };
}

export function AppShell() {
  const { dark, toggle } = useDarkMode();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const isNotFound = useRouterState({
    select: (s) => s.matches.length <= 1,
  });
  const isRouterPending = useRouterState({ select: (s) => s.status === "pending" });
  const { isAuthenticated, user, logout } = useAuth();
  const isStaff = user?.globalRole === "staff";
  const visibleNav = isStaff ? staffNav : ownerNav;
  const visibleHelpNav = isStaff ? helpNav.filter((h) => h.to !== "/getting-started") : helpNav;
  const { isFetching, isSwitchingHostel, tenants } = useHostel();
  const { subscription } = usePlan();
  const pendingDuesCount = isStaff
    ? 0
    : tenants.filter((t) => {
        if (t.status !== "active") return false;
        const cycle = getTenantCycleInfo(t);
        return !cycle.isCurrentCyclePaid || cycle.isNextCycleDue;
      }).length;
  const navigate = useNavigate();
  const { isTransitioning: isPageTransitioning, triggerTransition: triggerPageTransition } = useSectionTransition(200);
  const prevPathRef = useRef<string>(path);

  const isAuthPage = path === "/login" || path === "/signup";
  const isPublicPage = isAuthPage || path === "/pricing";

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (prevPathRef.current !== path) {
      prevPathRef.current = path;
      if (!isPublicPage) {
        triggerPageTransition(190);
      }
    }
  }, [path, isPublicPage, triggerPageTransition]);

  useEffect(() => {
    if (isNotFound) return;
    if (mounted && !isAuthenticated && !isPublicPage) {
      navigate({ to: "/login" });
    } else if (mounted && isAuthenticated && isStaff && !STAFF_ALLOWED_PATHS.has(path)) {
      navigate({ to: "/rooms" });
    }
  }, [mounted, isNotFound, isAuthenticated, isPublicPage, isStaff, path, navigate]);

  if (isNotFound || path === "/pricing") {
    return (
      <>
        <Suspense fallback={<RoutePendingSkeleton />}>
          <Outlet />
        </Suspense>
        {mounted && <Toaster position="top-right" richColors closeButton />}
      </>
    );
  }

  if (!mounted) {
    return isPublicPage ? (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        <AuthFormSkeleton />
      </div>
    ) : (
      <AppShellSkeleton />
    );
  }

  if (isAuthPage) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground p-4">
        {showSplash && (
          <Suspense fallback={null}>
            <SplashScreen onFinish={() => setShowSplash(false)} />
          </Suspense>
        )}
        <Suspense fallback={<AuthFormSkeleton />}>
          <Outlet />
        </Suspense>
        <Toaster position="top-right" richColors closeButton />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        {showSplash && (
          <Suspense fallback={null}>
            <SplashScreen onFinish={() => setShowSplash(false)} />
          </Suspense>
        )}
        <AppShellSkeleton />
      </>
    );
  }

  const initials = user?.name?.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase() ?? "PG";
  const showTopSyncBar = isFetching || isSwitchingHostel || isPageTransitioning || isRouterPending;

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {showSplash && (
        <Suspense fallback={null}>
          <SplashScreen onFinish={() => setShowSplash(false)} />
        </Suspense>
      )}
      {/* Desktop sidebar - Midnight Black theme with Highlighter Yellow active state */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-[#1F1F1F] bg-[#0B0B0B] text-white sticky top-0 h-screen z-30">
        <Brand />
        <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const active = path === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? "bg-[#EEFF2E] text-[#0B0B0B] font-semibold shadow-sm"
                    : "text-[#9CA3AF] hover:bg-[#1C1C1C] hover:text-white"
                }`}
              >
                <item.icon className="h-4.5 w-4.5 shrink-0" size={18} />
                {item.label}
              </Link>
            );
          })}

          <div className="pt-4 mt-3 border-t border-[#1F1F1F]">
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
              HELP
            </p>
            <div className="space-y-1">
              {visibleHelpNav.map((item) => {
                const active = path === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      active
                        ? "bg-[#EEFF2E] text-[#0B0B0B] font-semibold shadow-sm"
                        : "text-[#9CA3AF] hover:bg-[#1C1C1C] hover:text-white"
                    }`}
                  >
                    <item.icon className="h-4.5 w-4.5 shrink-0" size={18} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-72 bg-[#0B0B0B] text-white flex flex-col h-full shadow-2xl border-r border-[#1F1F1F]">
            <div className="flex items-center justify-between p-4 border-b border-[#1F1F1F]">
              <Brand compact />
              <button onClick={() => setMobileOpen(false)} className="p-2 rounded-lg hover:bg-[#1C1C1C] text-[#9CA3AF] hover:text-white" aria-label="Close menu">
                <X size={18} />
              </button>
            </div>
            <div className="p-3 border-b border-[#1F1F1F]">
              <HostelSwitcher compact />
            </div>
            <nav className="flex-1 px-3 py-2 space-y-1 overflow-y-auto">
              {visibleNav.map((item) => {
                const active = path === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                      active ? "bg-[#EEFF2E] text-[#0B0B0B] font-semibold" : "text-[#9CA3AF] hover:bg-[#1C1C1C] hover:text-white"
                    }`}
                  >
                    <item.icon size={18} />
                    {item.label}
                  </Link>
                );
              })}

              <div className="pt-3 mt-2 border-t border-[#1F1F1F]">
                <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280]">
                  HELP
                </p>
                <div className="space-y-1">
                  {visibleHelpNav.map((item) => {
                    const active = path === item.to;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                          active ? "bg-[#EEFF2E] text-[#0B0B0B] font-semibold" : "text-[#9CA3AF] hover:bg-[#1C1C1C] hover:text-white"
                        }`}
                      >
                        <item.icon size={18} />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              </div>
            </nav>

            {/* Mobile user profile & logout footer */}
            <div className="p-3 border-t border-[#1F1F1F] bg-[#121212] mt-auto">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    setProfileOpen(true);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-90"
                >
                  <div className="w-9 h-9 rounded-full bg-[#EEFF2E] text-[#0B0B0B] font-bold text-xs flex items-center justify-center border border-border shadow-sm shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold leading-tight text-white truncate">{user?.name ?? "PG Owner"}</p>
                    <p className="text-xs text-[#9CA3AF] leading-tight truncate">{user?.email || "View Profile"}</p>
                  </div>
                </button>
                <button
                  onClick={() => {
                    setMobileOpen(false);
                    logout();
                    navigate({ to: "/login" });
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1F1F1F] hover:bg-destructive/20 text-[#9CA3AF] hover:text-destructive transition-colors text-xs font-medium shrink-0"
                  title="Log out"
                  aria-label="Log out"
                >
                  <LogOut size={15} />
                  <span>Logout</span>
                </button>
              </div>
            </div>
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Global Top Sync / Transition Bar */}
        {showTopSyncBar && (
          <div className="fixed top-0 inset-x-0 z-50 h-0.5 bg-transparent overflow-hidden pointer-events-none">
            <div className="h-full w-1/2 bg-[#EEFF2E] shadow-[0_0_8px_#EEFF2E] animate-[shimmer_1s_infinite]" />
          </div>
        )}
        {/* Top bar */}
        <header className="sticky top-0 z-30 bg-background/90 backdrop-blur border-b border-border">
          <div className="flex items-center justify-between px-4 lg:px-8 h-16">
            <div className="flex items-center gap-3 lg:hidden">
              <button onClick={() => setMobileOpen(true)} className="p-2 rounded-lg hover:bg-muted" aria-label="Open menu">
                <Menu size={20} />
              </button>
              <BrandLogo size="sm" textColor="adaptive" subtitle="" />
            </div>
            <div className="hidden lg:block shrink-0">
              <h2 className="font-display text-lg font-bold text-foreground">
                {visibleNav.find((n) => n.to === path)?.label ?? visibleHelpNav.find((n) => n.to === path)?.label ?? "Dashboard"}
              </h2>
              <p className="text-xs text-muted-foreground" suppressHydrationWarning>
                {new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              </p>
            </div>
            <div className="hidden md:flex items-center mx-2 min-w-0">
              <HostelSwitcher />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {!isStaff && (
                <Link to="/notifications" className="relative p-2 rounded-lg hover:bg-muted text-foreground transition-colors" aria-label="Notifications">
                  <Bell size={18} />
                  {pendingDuesCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-destructive" />
                  )}
                </Link>
              )}
              <button onClick={toggle} className="p-2 rounded-lg hover:bg-muted text-foreground transition-colors" aria-label="Toggle theme">
                {dark ? <Sun size={18} /> : <Moon size={18} />}
              </button>
              <div className="flex items-center gap-1.5 sm:gap-2 pl-2 ml-1 border-l border-border">
                <button
                  type="button"
                  onClick={() => setProfileOpen(true)}
                  className="flex items-center gap-2 rounded-xl px-1.5 py-1 hover:bg-muted transition-colors text-left"
                  title="Open Profile Details"
                >
                  <div className="w-8 h-8 rounded-full bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] font-bold text-xs flex items-center justify-center border border-border shadow-sm shrink-0">
                    {initials}
                  </div>
                  <div className="hidden md:block max-w-[140px]">
                    <p className="text-sm font-semibold leading-tight text-foreground truncate">{user?.name ?? "PG Owner"}</p>
                    <p className="text-xs text-muted-foreground leading-tight">{isStaff ? "Staff View" : "Property Owner"}</p>
                  </div>
                </button>
                <button
                  onClick={() => { logout(); navigate({ to: "/login" }); }}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-destructive transition-colors shrink-0"
                  title="Log out"
                  aria-label="Log out"
                >
                  <LogOut size={16} />
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 lg:px-8 py-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto">
          {!isStaff && subscription?.status === "trialing" && (
            <div className="mb-5 rounded-xl border border-[#EEFF2E]/50 bg-[#0B0B0B] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
              <span className="inline-flex items-center gap-2 font-medium">
                <Sparkles size={14} className="text-[#EEFF2E] shrink-0" />
                <span>
                  <strong className="text-[#EEFF2E]">{subscription.daysLeft} day{subscription.daysLeft === 1 ? "" : "s"} left</strong> in your {subscription.plan.name} trial — enjoy all Starter features up to {subscription.limits.beds} beds.
                </span>
              </span>
              <Link
                to="/billing"
                className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-[#EEFF2E] text-[#0B0B0B] font-semibold hover:brightness-95 transition"
              >
                Upgrade <ArrowRight size={12} />
              </Link>
            </div>
          )}
          {isPageTransitioning || isRouterPending ? (
            <RoutePendingSkeleton />
          ) : (
            <Suspense fallback={<RoutePendingSkeleton />}>
              <Outlet />
            </Suspense>
          )}
        </main>

        {/* Mobile bottom tab - sleek dark bar */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#0B0B0B] text-white border-t border-[#1F1F1F]">
          <div className={`grid px-2 py-1.5 ${isStaff ? "grid-cols-2" : "grid-cols-5"}`}>
            {(isStaff ? staffNav : ownerNav.slice(0, 5)).map((item) => {
              const active = path === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                    active ? "text-[#EEFF2E] font-semibold" : "text-[#9CA3AF]"
                  }`}
                >
                  <item.icon size={19} strokeWidth={active ? 2.5 : 2} />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
      {profileOpen && (
        <Suspense fallback={null}>
          <ProfileDialog open={profileOpen} onClose={() => setProfileOpen(false)} />
        </Suspense>
      )}
      <Suspense fallback={null}>
        <UpgradeModal />
      </Suspense>
      <Toaster position="top-right" richColors closeButton />
    </div>
  );
}

function Brand({ compact }: { compact?: boolean }) {
  return (
    <div className={compact ? "" : "p-5 border-b border-[#1F1F1F]"}>
      <BrandLogo size={compact ? "sm" : "md"} textColor="white" subtitle="PG Manager" />
    </div>
  );
}
