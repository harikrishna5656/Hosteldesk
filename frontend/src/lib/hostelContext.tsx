import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useAuth } from "./auth";
import {
  Hostel,
  Room,
  Tenant,
  Payment,
  Expense,
} from "./mockData";

import { API_URL } from "./apiConfig";
import { emitPlanLimitIf402 } from "./planContext";

export interface LoadingStates {
  addHostel: boolean;
  addRoom: boolean;
  addRoomsBulk: boolean;
  updateRoom: boolean;
  deleteRoom: boolean;
  addTenant: boolean;
  updateTenant: boolean;
  deleteTenant: boolean;
  addPayment: boolean;
  addExpense: boolean;
}

interface HostelContextType {
  hostels: Hostel[];
  activeHostelId: string | "all";
  activeHostel: Hostel | null;
  isPortfolioView: boolean;
  setActiveHostelId: (id: string | "all") => void;
  addHostel: (hostel: Omit<Hostel, "id">) => Promise<void>;

  // Loading & Fetching States
  isInitialLoading: boolean;
  isFetching: boolean;
  isSwitchingHostel: boolean;
  loadingStates: LoadingStates;

  // Scoped Data Collections
  rooms: Room[];
  allRooms: Room[];
  tenants: Tenant[];
  allTenants: Tenant[];
  payments: Payment[];
  allPayments: Payment[];
  expenses: Expense[];
  allExpenses: Expense[];

  // Mutations
  addRoom: (room: Omit<Room, "id" | "hostelId"> & { hostelId?: string }) => Promise<void>;
  addRoomsBulk: (
    rooms: Array<Omit<Room, "id" | "hostelId" | "occupied"> & { hostelId?: string }>,
    options?: { skipDuplicates?: boolean }
  ) => Promise<{ createdCount: number; skippedNumbers: string[] }>;
  updateRoom: (room: Room) => Promise<void>;
  deleteRoom: (id: string) => { success: boolean; error?: string };
  canDeleteRoom: (roomId: string) => { allowed: boolean; reason?: string; activeCount: number };

  addTenant: (
    tenant: Omit<Tenant, "id" | "hostelId"> & { hostelId?: string },
    checkInMeta?: {
      collectAdvance?: boolean;
      advanceMethod?: string;
      collectRent?: boolean;
      rentMethod?: string;
      aadhaarLast4?: string;
      consentAccepted?: boolean;
      aadhaarFile?: File;
    }
  ) => Promise<{ tenant: Tenant; welcomeEmailSent: boolean; createdPayments: Payment[] }>;
  resendCheckinWelcome: (tenantId: string) => Promise<void>;
  getTenantAadhaarUrl: (tenantId: string) => Promise<{ signedUrl: string; expiresIn: number; mimeType: string; aadhaarLast4?: string | null }>;
  deleteTenantAadhaar: (tenantId: string) => Promise<void>;
  updateTenant: (tenant: Tenant, extra?: { refundMethod?: Payment["method"] }) => Promise<void>;
  deleteTenant: (id: string) => void;

  addPayment: (payment: Omit<Payment, "id" | "hostelId"> & { hostelId?: string }) => Promise<void>;
  addExpense: (expense: Omit<Expense, "id" | "hostelId"> & { hostelId?: string }) => Promise<void>;
  refreshData: () => Promise<void>;
}

const HostelContext = createContext<HostelContextType | undefined>(undefined);

const isUUID = (str: any): boolean =>
  typeof str === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());

const generateUUID = (): string => {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

// Helper to detect and purge legacy mock seeds
const isLegacySeed = (list: any[]) =>
  Array.isArray(list) &&
  list.some(
    (item) =>
      item?.id === "h_sunrise" ||
      item?.id === "h_greenvalley" ||
      item?.hostelId === "h_sunrise" ||
      item?.id === "r1" ||
      item?.id === "t1" ||
      (typeof item?.id === "string" && item.id.startsWith("h_179"))
  );

export function HostelProvider({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated } = useAuth();

  // Helper for auth headers
  const getAuthHeaders = useCallback((): HeadersInit => {
    return {
      "Content-Type": "application/json",
      ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}),
    };
  }, [user?.token]);

  // 1. Hostels state (strictly isolated per authenticated user)
  const [hostels, setHostels] = useState<Hostel[]>([]);

  // 2. Active Hostel Selection ('all' or specific hostel UUID)
  const [activeHostelId, setActiveHostelIdState] = useState<string | "all">("all");

  // 3. Domain entities state
  const [roomsList, setRoomsList] = useState<Room[]>([]);
  const [tenantsList, setTenantsList] = useState<Tenant[]>([]);
  const [paymentsList, setPaymentsList] = useState<Payment[]>([]);
  const [expensesList, setExpensesList] = useState<Expense[]>([]);

  // 4. Loading & mutation states
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [isFetching, setIsFetching] = useState<boolean>(false);
  const [isSwitchingHostel, setIsSwitchingHostel] = useState<boolean>(false);
  const [loadingStates, setLoadingStates] = useState<LoadingStates>({
    addHostel: false,
    addRoom: false,
    addRoomsBulk: false,
    updateRoom: false,
    deleteRoom: false,
    addTenant: false,
    updateTenant: false,
    deleteTenant: false,
    addPayment: false,
    addExpense: false,
  });
  const switchTimerRef = useRef<number | null>(null);

  const setMutationLoading = useCallback((key: keyof LoadingStates, value: boolean) => {
    setLoadingStates((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Reset or load state whenever authenticated user switches (multitenant client isolation)
  useEffect(() => {
    if (!isAuthenticated || !user?.id) {
      setHostels([]);
      setActiveHostelIdState("all");
      setRoomsList([]);
      setTenantsList([]);
      setPaymentsList([]);
      setExpensesList([]);
      setIsInitialLoading(false);
      setIsFetching(false);
      return;
    }

    setIsInitialLoading(true);

    // Load cached data specifically scoped to this user
    try {
      const uKey = `hostelpms_${user.id}_`;
      const storedHostels = localStorage.getItem(`${uKey}hostels`);
      const storedRooms = localStorage.getItem(`${uKey}rooms`);
      const storedTenants = localStorage.getItem(`${uKey}tenants`);
      const storedPayments = localStorage.getItem(`${uKey}payments`);
      const storedExpenses = localStorage.getItem(`${uKey}expenses`);
      const storedActiveId = localStorage.getItem(`${uKey}active_hostel_id`);

      setHostels(storedHostels ? JSON.parse(storedHostels) : []);
      setRoomsList(storedRooms ? JSON.parse(storedRooms) : []);
      setTenantsList(storedTenants ? JSON.parse(storedTenants) : []);
      setPaymentsList(storedPayments ? JSON.parse(storedPayments) : []);
      setExpensesList(storedExpenses ? JSON.parse(storedExpenses) : []);
      setActiveHostelIdState(storedActiveId && isUUID(storedActiveId) ? storedActiveId : "all");
    } catch {}
  }, [user?.id, isAuthenticated]);

  // Synchronize state with User-Scoped LocalStorage
  useEffect(() => {
    if (!user?.id || !isAuthenticated) return;
    try {
      const uKey = `hostelpms_${user.id}_`;
      localStorage.setItem(`${uKey}hostels`, JSON.stringify(hostels));
      localStorage.setItem(`${uKey}active_hostel_id`, activeHostelId);
      localStorage.setItem(`${uKey}rooms`, JSON.stringify(roomsList));
      localStorage.setItem(`${uKey}tenants`, JSON.stringify(tenantsList));
      localStorage.setItem(`${uKey}payments`, JSON.stringify(paymentsList));
      localStorage.setItem(`${uKey}expenses`, JSON.stringify(expensesList));
    } catch {}
  }, [user?.id, isAuthenticated, hostels, activeHostelId, roomsList, tenantsList, paymentsList, expensesList]);

  // LIVE DATABASE FETCH FUNCTION (Strictly scoped with JWT Authorization + cold-start retry)
  const refreshData = useCallback(async () => {
    if (!API_URL || !isAuthenticated || !user?.token) {
      setIsInitialLoading(false);
      setIsFetching(false);
      return;
    }

    const fetchAllCollections = async () => {
      const headers = { Authorization: `Bearer ${user.token}` };
      const isStaff = user.globalRole === "staff";
      const baseRequests = [
        fetch(`${API_URL}/api/hostels`, { headers }),
        fetch(`${API_URL}/api/rooms`, { headers }),
        fetch(`${API_URL}/api/tenants`, { headers }),
      ];
      if (!isStaff) {
        baseRequests.push(
          fetch(`${API_URL}/api/payments`, { headers }),
          fetch(`${API_URL}/api/expenses`, { headers })
        );
      }
      return Promise.all(baseRequests);
    };

    const applyFetchedResponses = async (responses: Response[]) => {
      const [hRes, rRes, tRes, pRes, eRes] = responses;
      if (hRes?.ok) {
        const hData = await hRes.json();
        if (Array.isArray(hData)) setHostels(hData);
      }
      if (rRes?.ok) {
        const rData = await rRes.json();
        if (Array.isArray(rData)) setRoomsList(rData);
      }
      if (tRes?.ok) {
        const tData = await tRes.json();
        if (Array.isArray(tData)) setTenantsList(tData);
      }
      if (pRes?.ok) {
        const pData = await pRes.json();
        if (Array.isArray(pData)) setPaymentsList(pData);
      }
      if (eRes?.ok) {
        const eData = await eRes.json();
        if (Array.isArray(eData)) setExpensesList(eData);
      }
    };

    const isTransientGatewayError = (responses: Response[]) =>
      responses.some((r) => r.status === 502 || r.status === 503 || r.status === 504);

    setIsFetching(true);
    try {
      let responses = await fetchAllCollections();

      if (isTransientGatewayError(responses)) {
        // Wake backend via health endpoint and retry once cleanly
        await fetch(`${API_URL}/api/health/ping`).catch(() => null);
        await new Promise((r) => setTimeout(r, 1500));
        responses = await fetchAllCollections();
      }

      await applyFetchedResponses(responses);
    } catch (err) {
      // One automatic health-warm + retry on network failure (e.g. cold start)
      try {
        await fetch(`${API_URL}/api/health/ping`).catch(() => null);
        await new Promise((r) => setTimeout(r, 1500));
        const retryResponses = await fetchAllCollections();
        await applyFetchedResponses(retryResponses);
      } catch (retryErr) {
        console.warn("[HostelContext] Live API sync offline/unreachable:", retryErr ?? err);
      }
    } finally {
      setIsFetching(false);
      setIsInitialLoading(false);
      setIsSwitchingHostel(false);
    }
  }, [isAuthenticated, user?.token]);

  // Trigger live API fetch on mount and whenever user switches
  useEffect(() => {
    if (isAuthenticated && user?.token) {
      refreshData();
    } else {
      setIsInitialLoading(false);
    }
  }, [refreshData, isAuthenticated, user?.token]);

  // Keep backend warm every 5 minutes while an active client session is open
  useEffect(() => {
    if (!API_URL || !isAuthenticated || typeof window === "undefined") return;

    const pingBackend = () => {
      if (document.visibilityState === "hidden") return;
      fetch(`${API_URL}/api/health/ping`, { method: "GET" }).catch(() => null);
    };

    const intervalId = window.setInterval(pingBackend, 5 * 60 * 1000);
    return () => window.clearInterval(intervalId);
  }, [isAuthenticated]);

  // Fallback active property
  useEffect(() => {
    if (activeHostelId !== "all" && hostels.length > 0 && !hostels.some((h) => h.id === activeHostelId)) {
      setActiveHostelIdState("all");
    }
  }, [hostels, activeHostelId]);

  const setActiveHostelId = useCallback((id: string | "all") => {
    setIsSwitchingHostel(true);
    setActiveHostelIdState(id);
    if (typeof window !== "undefined") {
      if (switchTimerRef.current !== null) {
        window.clearTimeout(switchTimerRef.current);
      }
      switchTimerRef.current = window.setTimeout(() => {
        setIsSwitchingHostel(false);
        switchTimerRef.current = null;
      }, 280);
    }
  }, []);

  const isPortfolioView = activeHostelId === "all";

  const activeHostel = useMemo(() => {
    if (activeHostelId === "all") return null;
    return hostels.find((h) => h.id === activeHostelId) || null;
  }, [hostels, activeHostelId]);

  const currentHostelId = useMemo(() => {
    return activeHostelId === "all" ? hostels[0]?.id : activeHostelId;
  }, [activeHostelId, hostels]);

  // Dynamically reconcile room occupied count with active residents
  const reconciledRoomsList = useMemo(() => {
    return roomsList.map((room) => {
      const activeResidentsInRoom = tenantsList.filter(
        (tenant) =>
          (!tenant.hostelId || !room.hostelId || tenant.hostelId === room.hostelId) &&
          String(tenant.roomNumber).trim() === String(room.number).trim() &&
          tenant.status !== "left"
      );
      const computedOccupied = Math.min(room.capacity, activeResidentsInRoom.length);
      const status: Room["status"] =
        room.status === "maintenance"
          ? "maintenance"
          : computedOccupied >= room.capacity
          ? "occupied"
          : "available";

      return {
        ...room,
        occupied: computedOccupied,
        status,
      };
    });
  }, [roomsList, tenantsList]);

  // Filtered collections
  const rooms = useMemo(() => {
    if (activeHostelId === "all") return reconciledRoomsList;
    return reconciledRoomsList.filter((r) => r.hostelId === activeHostelId);
  }, [reconciledRoomsList, activeHostelId]);

  const tenants = useMemo(() => {
    if (activeHostelId === "all") return tenantsList;
    return tenantsList.filter((t) => t.hostelId === activeHostelId);
  }, [tenantsList, activeHostelId]);

  const payments = useMemo(() => {
    if (activeHostelId === "all") return paymentsList;
    return paymentsList.filter((p) => p.hostelId === activeHostelId);
  }, [paymentsList, activeHostelId]);

  const expenses = useMemo(() => {
    if (activeHostelId === "all") return expensesList;
    return expensesList.filter((e) => e.hostelId === activeHostelId);
  }, [expensesList, activeHostelId]);

  // MUTATIONS (Optimistic UI update + Live Backend/Supabase API sync)

  const addHostel = useCallback(
    async (newHostelData: Omit<Hostel, "id">) => {
      setMutationLoading("addHostel", true);
      const prevActiveId = activeHostelId;
      const newHostel: Hostel = {
        ...newHostelData,
        id: generateUUID(),
      };
      setHostels((prev) => [...prev, newHostel]);
      setActiveHostelIdState(newHostel.id);

      try {
        if (API_URL) {
          const res = await fetch(`${API_URL}/api/hostels`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify(newHostelData),
          });
          if (res.ok) {
            const saved = await res.json();
            setHostels((prev) => [...prev.filter((h) => h.id !== newHostel.id), saved]);
            setActiveHostelIdState(saved.id);
            if (typeof window !== "undefined") window.dispatchEvent(new Event("hosteldesk:usage-changed"));
          } else {
            const errData = await res.json().catch(() => ({}));
            emitPlanLimitIf402(res.status, errData);
            setHostels((prev) => prev.filter((h) => h.id !== newHostel.id));
            setActiveHostelIdState(prevActiveId);
            throw new Error(errData.error || "Failed to create hostel branch");
          }
        }
      } finally {
        setMutationLoading("addHostel", false);
      }
    },
    [activeHostelId, getAuthHeaders, setMutationLoading]
  );

  const addRoom = useCallback(
    async (roomData: Omit<Room, "id" | "hostelId"> & { hostelId?: string }) => {
      setMutationLoading("addRoom", true);
      const targetHostelId = roomData.hostelId || currentHostelId || hostels[0]?.id || "";
      const tempId = "r_" + Date.now();
      const newRoom: Room = {
        ...roomData,
        id: tempId,
        hostelId: targetHostelId,
      };
      setRoomsList((prev) => [...prev, newRoom]);

      try {
        if (API_URL) {
          const res = await fetch(`${API_URL}/api/rooms`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ ...roomData, hostelId: targetHostelId }),
          });
          if (res.ok) {
            const saved = await res.json();
            setRoomsList((prev) => [...prev.filter((r) => r.id !== tempId), saved]);
            if (typeof window !== "undefined") window.dispatchEvent(new Event("hosteldesk:usage-changed"));
          } else {
            const errData = await res.json().catch(() => ({}));
            emitPlanLimitIf402(res.status, errData);
            setRoomsList((prev) => prev.filter((r) => r.id !== tempId));
            throw new Error(errData.error || "Failed to add room");
          }
        }
      } finally {
        setMutationLoading("addRoom", false);
      }
    },
    [currentHostelId, hostels, getAuthHeaders, setMutationLoading]
  );

  const addRoomsBulk = useCallback(
    async (
      roomsData: Array<Omit<Room, "id" | "hostelId" | "occupied"> & { hostelId?: string }>,
      options?: { skipDuplicates?: boolean }
    ): Promise<{ createdCount: number; skippedNumbers: string[] }> => {
      setMutationLoading("addRoomsBulk", true);
      const targetHostelId = roomsData[0]?.hostelId || currentHostelId || hostels[0]?.id || "";
      const skipDuplicates = options?.skipDuplicates ?? true;

      try {
        if (API_URL) {
          const res = await fetch(`${API_URL}/api/rooms/bulk`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({
              hostelId: targetHostelId,
              rooms: roomsData.map((r) => ({ ...r, hostelId: r.hostelId || targetHostelId })),
              skipDuplicates,
            }),
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            emitPlanLimitIf402(res.status, data);
            throw new Error(data.error || "Failed to create rooms");
          }
          const created: Room[] = Array.isArray(data.created) ? data.created : [];
          if (created.length > 0) {
            setRoomsList((prev) => [...prev, ...created]);
            if (typeof window !== "undefined") window.dispatchEvent(new Event("hosteldesk:usage-changed"));
          }
          return {
            createdCount: created.length,
            skippedNumbers: Array.isArray(data.skippedNumbers) ? data.skippedNumbers : [],
          };
        }

        // Offline / local fallback
        const existingKeys = new Set(
          roomsList.map((r) => `${r.hostelId}:${String(r.number).trim().toLowerCase()}`)
        );
        const createdLocal: Room[] = [];
        const skippedNumbers: string[] = [];

        roomsData.forEach((item, idx) => {
          const hId = item.hostelId || targetHostelId;
          const num = String(item.number).trim();
          const key = `${hId}:${num.toLowerCase()}`;
          if (existingKeys.has(key)) {
            skippedNumbers.push(num);
            return;
          }
          existingKeys.add(key);
          createdLocal.push({
            ...item,
            id: `r_${Date.now()}_${idx}`,
            hostelId: hId,
            occupied: 0,
          });
        });

        if (!skipDuplicates && skippedNumbers.length > 0) {
          throw new Error(`Rooms already exist: ${skippedNumbers.join(", ")}`);
        }
        if (createdLocal.length === 0) {
          throw new Error(`All specified room numbers already exist (${skippedNumbers.join(", ")})`);
        }

        setRoomsList((prev) => [...prev, ...createdLocal]);
        return { createdCount: createdLocal.length, skippedNumbers };
      } finally {
        setMutationLoading("addRoomsBulk", false);
      }
    },
    [currentHostelId, hostels, roomsList, getAuthHeaders, setMutationLoading]
  );

  const updateRoom = useCallback(async (room: Room) => {
    setMutationLoading("updateRoom", true);
    setRoomsList((prev) => prev.map((r) => (r.id === room.id ? room : r)));

    try {
      if (API_URL && !room.id.startsWith("r_")) {
        await fetch(`${API_URL}/api/rooms/${room.id}`, {
          method: "PUT",
          headers: getAuthHeaders(),
          body: JSON.stringify(room),
        });
      }
    } catch {} finally {
      setMutationLoading("updateRoom", false);
    }
  }, [getAuthHeaders, setMutationLoading]);

  const canDeleteRoom = useCallback(
    (roomId: string): { allowed: boolean; reason?: string; activeCount: number } => {
      const room = roomsList.find((r) => r.id === roomId);
      if (!room) return { allowed: false, reason: "Room not found", activeCount: 0 };
      const activeTenantsInRoom = tenantsList.filter(
        (t) =>
          (!t.hostelId || t.hostelId === room.hostelId) &&
          String(t.roomNumber) === String(room.number) &&
          t.status !== "left"
      );
      if (room.occupied > 0 || activeTenantsInRoom.length > 0) {
        const count = Math.max(room.occupied, activeTenantsInRoom.length);
        return {
          allowed: false,
          activeCount: count,
          reason: `Cannot delete Room ${room.number}: It has ${count} occupied resident(s). All tenants must vacate or check out before this room can be deleted.`,
        };
      }
      return { allowed: true, activeCount: 0 };
    },
    [roomsList, tenantsList]
  );

  const deleteRoom = useCallback(
    (id: string): { success: boolean; error?: string } => {
      const check = canDeleteRoom(id);
      if (!check.allowed) {
        return { success: false, error: check.reason };
      }
      setRoomsList((prev) => prev.filter((r) => r.id !== id));

      if (API_URL && !id.startsWith("r_")) {
        fetch(`${API_URL}/api/rooms/${id}`, {
          method: "DELETE",
          headers: getAuthHeaders(),
        }).catch(() => {});
      }
      return { success: true };
    },
    [canDeleteRoom, getAuthHeaders]
  );

  const addTenant = useCallback(
    async (
      tenantData: Omit<Tenant, "id" | "hostelId"> & { hostelId?: string },
      checkInMeta?: {
        collectAdvance?: boolean;
        advanceMethod?: string;
        collectRent?: boolean;
        rentMethod?: string;
        aadhaarLast4?: string;
        consentAccepted?: boolean;
        aadhaarFile?: File;
      }
    ): Promise<{ tenant: Tenant; welcomeEmailSent: boolean; createdPayments: Payment[] }> => {
      setMutationLoading("addTenant", true);
      const targetHostelId = tenantData.hostelId || currentHostelId || hostels[0]?.id || "";
      const tempId = "t_" + Date.now();
      const newTenant: Tenant = {
        ...tenantData,
        id: tempId,
        hostelId: targetHostelId,
        aadhaarLast4: checkInMeta?.aadhaarLast4 || tenantData.aadhaarLast4 || null,
      };

      // Optimistic update
      setTenantsList((prev) => [newTenant, ...prev]);

      // Automatically update room's occupied bed count
      setRoomsList((prev) =>
        prev.map((r) => {
          if (r.hostelId === targetHostelId && String(r.number) === String(newTenant.roomNumber)) {
            const newOccupied = r.occupied + 1;
            const newStatus =
              r.status === "maintenance"
                ? "maintenance"
                : newOccupied >= r.capacity
                ? "occupied"
                : "available";
            return {
              ...r,
              occupied: newOccupied,
              status: newStatus,
            };
          }
          return r;
        })
      );

      const rollbackOptimistic = () => {
        setTenantsList((prev) => prev.filter((t) => t.id !== tempId));
        setRoomsList((prev) =>
          prev.map((r) => {
            if (r.hostelId === targetHostelId && String(r.number) === String(newTenant.roomNumber)) {
              const revertedOccupied = Math.max(0, r.occupied - 1);
              const revertedStatus =
                r.status === "maintenance"
                  ? "maintenance"
                  : revertedOccupied >= r.capacity
                  ? "occupied"
                  : "available";
              return {
                ...r,
                occupied: revertedOccupied,
                status: revertedStatus,
              };
            }
            return r;
          })
        );
      };

      try {
        if (!API_URL) {
          throw new Error("Backend API is not connected.");
        }
        const { aadhaarFile, ...metaFields } = checkInMeta || {};
        const res = await fetch(`${API_URL}/api/tenants`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            ...tenantData,
            hostelId: targetHostelId,
            sendWelcomeEmail: true,
            ...metaFields,
          }),
        });
        if (!res.ok) {
          let errMsg = "Failed to check in tenant.";
          try {
            const errData = await res.json();
            if (errData?.error) errMsg = errData.error;
          } catch {}
          throw new Error(errMsg);
        }
        const data = await res.json();
        const welcomeEmailSent = Boolean(data.welcomeEmailSent);
        const createdPayments: Payment[] = Array.isArray(data.createdPayments) ? data.createdPayments : [];
        let savedTenant: Tenant = { ...data };
        delete (savedTenant as any).welcomeEmailSent;
        delete (savedTenant as any).createdPayments;

        // Upload Aadhaar ID proof to private Supabase S3 bucket if provided
        if (aadhaarFile && savedTenant.id && !savedTenant.id.startsWith("t_")) {
          const fd = new FormData();
          fd.append("file", aadhaarFile);
          if (metaFields.aadhaarLast4) fd.append("aadhaarLast4", metaFields.aadhaarLast4);
          if (metaFields.consentAccepted) fd.append("consentAccepted", "true");

          const authHdrs = getAuthHeaders() as Record<string, string>;
          const uploadHeaders: Record<string, string> = {};
          if (authHdrs.Authorization) uploadHeaders.Authorization = authHdrs.Authorization;

          const upRes = await fetch(`${API_URL}/api/tenants/${savedTenant.id}/aadhaar`, {
            method: "POST",
            headers: uploadHeaders,
            body: fd,
          });
          if (upRes.ok) {
            const upData = await upRes.json();
            if (upData?.tenant) {
              savedTenant = upData.tenant;
            }
          }
        }

        setTenantsList((prev) => [savedTenant, ...prev.filter((t) => t.id !== tempId && t.id !== savedTenant.id)]);
        if (createdPayments.length > 0) {
          setPaymentsList((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const uniqueNew = createdPayments.filter((p) => !existingIds.has(p.id));
            return [...uniqueNew, ...prev];
          });
        }
        return { tenant: savedTenant, welcomeEmailSent, createdPayments };
      } catch (err) {
        rollbackOptimistic();
        throw err;
      } finally {
        setMutationLoading("addTenant", false);
      }
    },
    [currentHostelId, hostels, getAuthHeaders, setMutationLoading]
  );

  const getTenantAadhaarUrl = useCallback(
    async (tenantId: string) => {
      if (!API_URL) throw new Error("Backend API is not connected.");
      const res = await fetch(`${API_URL}/api/tenants/${tenantId}/aadhaar-url`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to load ID proof URL.");
      }
      return data;
    },
    [getAuthHeaders]
  );

  const deleteTenantAadhaar = useCallback(
    async (tenantId: string) => {
      if (!API_URL) throw new Error("Backend API is not connected.");
      const res = await fetch(`${API_URL}/api/tenants/${tenantId}/aadhaar`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to delete ID proof.");
      }
      if (data?.tenant) {
        setTenantsList((prev) => prev.map((t) => (t.id === tenantId ? data.tenant : t)));
      }
    },
    [getAuthHeaders]
  );

  const resendCheckinWelcome = useCallback(
    async (tenantId: string) => {
      if (!API_URL) {
        throw new Error("Backend API is not connected.");
      }
      const res = await fetch(`${API_URL}/api/email/checkin-welcome`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ tenantId }),
      });
      if (!res.ok) {
        let errMsg = "Failed to send check-in welcome email.";
        try {
          const errData = await res.json();
          if (errData?.error) errMsg = errData.error;
        } catch {}
        throw new Error(errMsg);
      }
    },
    [getAuthHeaders]
  );

  const updateTenant = useCallback(async (updatedTenant: Tenant, extra?: { refundMethod?: Payment["method"] }) => {
    setMutationLoading("updateTenant", true);
    setTenantsList((prev) => {
      const oldTenant = prev.find((t) => t.id === updatedTenant.id);

      // Check if checkout occurred
      if (oldTenant && oldTenant.status !== "left" && updatedTenant.status === "left") {
        setRoomsList((rooms) =>
          rooms.map((r) => {
            const matchesHostel = !updatedTenant.hostelId || r.hostelId === updatedTenant.hostelId;
            if (matchesHostel && String(r.number) === String(updatedTenant.roomNumber)) {
              const newOccupied = Math.max(0, r.occupied - 1);
              const newStatus =
                r.status === "maintenance"
                  ? "maintenance"
                  : newOccupied >= r.capacity
                  ? "occupied"
                  : "available";
              return {
                ...r,
                occupied: newOccupied,
                status: newStatus,
              };
            }
            return r;
          })
        );
      }

      return prev.map((t) => (t.id === updatedTenant.id ? updatedTenant : t));
    });

    try {
      if (API_URL && !updatedTenant.id.startsWith("t_")) {
        const res = await fetch(`${API_URL}/api/tenants/${updatedTenant.id}`, {
          method: "PUT",
          headers: getAuthHeaders(),
          body: JSON.stringify({ ...updatedTenant, ...(extra || {}) }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.refundPayment) {
            setPaymentsList((prev) => {
              if (prev.some((p) => p.id === data.refundPayment.id)) return prev;
              return [data.refundPayment, ...prev];
            });
          }
        }
      }
    } catch {} finally {
      setMutationLoading("updateTenant", false);
    }
  }, [getAuthHeaders, setMutationLoading]);

  const deleteTenant = useCallback((id: string) => {
    setTenantsList((prev) => {
      const tenantToDelete = prev.find((t) => t.id === id);
      if (tenantToDelete && tenantToDelete.status !== "left") {
        setRoomsList((rooms) =>
          rooms.map((r) => {
            const matchesHostel = !tenantToDelete.hostelId || r.hostelId === tenantToDelete.hostelId;
            if (matchesHostel && String(r.number) === String(tenantToDelete.roomNumber)) {
              const newOccupied = Math.max(0, r.occupied - 1);
              const newStatus =
                r.status === "maintenance"
                  ? "maintenance"
                  : newOccupied >= r.capacity
                  ? "occupied"
                  : "available";
              return {
                ...r,
                occupied: newOccupied,
                status: newStatus,
              };
            }
            return r;
          })
        );
      }
      return prev.filter((t) => t.id !== id);
    });

    if (API_URL && !id.startsWith("t_")) {
      fetch(`${API_URL}/api/tenants/${id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      }).catch(() => {});
    }
  }, [getAuthHeaders]);

  const addPayment = useCallback(
    async (paymentData: Omit<Payment, "id" | "hostelId"> & { hostelId?: string }) => {
      setMutationLoading("addPayment", true);
      const targetHostelId = paymentData.hostelId || currentHostelId || hostels[0]?.id || "";
      const tempId = "p_" + Date.now();
      const newPayment: Payment = {
        ...paymentData,
        id: tempId,
        hostelId: targetHostelId,
      };
      setPaymentsList((prev) => [newPayment, ...prev]);

      try {
        if (API_URL) {
          const res = await fetch(`${API_URL}/api/payments`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ ...paymentData, hostelId: targetHostelId }),
          });
          if (res.ok) {
            const saved = await res.json();
            setPaymentsList((prev) => [saved, ...prev.filter((p) => p.id !== tempId && p.id !== saved.id)]);
          }
        }
      } catch {} finally {
        setMutationLoading("addPayment", false);
      }
    },
    [currentHostelId, hostels, getAuthHeaders, setMutationLoading]
  );

  const addExpense = useCallback(
    async (expenseData: Omit<Expense, "id" | "hostelId"> & { hostelId?: string }) => {
      setMutationLoading("addExpense", true);
      const targetHostelId = expenseData.hostelId || currentHostelId || hostels[0]?.id || "";
      const tempId = "e_" + Date.now();
      const newExpense: Expense = {
        ...expenseData,
        id: tempId,
        hostelId: targetHostelId,
      };
      setExpensesList((prev) => [newExpense, ...prev]);

      try {
        if (API_URL) {
          const res = await fetch(`${API_URL}/api/expenses`, {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ ...expenseData, hostelId: targetHostelId }),
          });
          if (res.ok) {
            const saved = await res.json();
            setExpensesList((prev) => [saved, ...prev.filter((e) => e.id !== tempId && e.id !== saved.id)]);
          }
        }
      } catch {} finally {
        setMutationLoading("addExpense", false);
      }
    },
    [currentHostelId, hostels, getAuthHeaders, setMutationLoading]
  );

  return (
    <HostelContext.Provider
      value={{
        hostels,
        activeHostelId,
        activeHostel,
        isPortfolioView,
        setActiveHostelId,
        addHostel,
        isInitialLoading,
        isFetching,
        isSwitchingHostel,
        loadingStates,
        rooms,
        allRooms: roomsList,
        tenants,
        allTenants: tenantsList,
        payments,
        allPayments: paymentsList,
        expenses,
        allExpenses: expensesList,
        addRoom,
        addRoomsBulk,
        updateRoom,
        deleteRoom,
        canDeleteRoom,
        addTenant,
        resendCheckinWelcome,
        getTenantAadhaarUrl,
        deleteTenantAadhaar,
        updateTenant,
        deleteTenant,
        addPayment,
        addExpense,
        refreshData,
      }}
    >
      {children}
    </HostelContext.Provider>
  );
}

export function useHostel() {
  const context = useContext(HostelContext);
  if (!context) {
    throw new Error("useHostel must be used within a HostelProvider");
  }
  return context;
}
