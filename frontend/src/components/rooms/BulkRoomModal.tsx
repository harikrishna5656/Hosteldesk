import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Layers, Plus, Trash2, X, Check, Loader2, AlertTriangle, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { type Room, formatINR, sharingCountToType } from "@/lib/mockData";
import { useHostel } from "@/lib/hostelContext";

interface BulkRoomModalProps {
  onClose: () => void;
}

interface SharingBatch {
  id: string;
  sharing: number;
  count: number;
  prefix: string;
  startNumber: number;
  rent: number;
  status: "available" | "maintenance";
}

interface GeneratedPreviewRoom {
  key: string;
  batchId: string;
  number: string;
  capacity: number;
  type: Room["type"];
  rent: number;
  floor: number;
  status: "available" | "maintenance";
  isDuplicate: boolean;
}

const SHARING_PRESETS = [
  { beds: 1, label: "1-Sharing", defaultRent: 10000 },
  { beds: 2, label: "2-Sharing", defaultRent: 8000 },
  { beds: 3, label: "3-Sharing", defaultRent: 6500 },
  { beds: 4, label: "4-Sharing", defaultRent: 5500 },
  { beds: 5, label: "5-Sharing", defaultRent: 5000 },
  { beds: 6, label: "6-Sharing", defaultRent: 4500 },
] as const;

function getNextStartNumberForFloor(existingNumbers: Set<string>, floor: number, prefix = ""): number {
  const base = floor === 0 ? 1 : floor * 100 + 1;
  let candidate = base;
  while (existingNumbers.has(`${prefix}${candidate}`.toLowerCase()) && candidate < base + 500) {
    candidate++;
  }
  return candidate;
}

export default function BulkRoomModal({ onClose }: BulkRoomModalProps) {
  const { activeHostel, hostels, isPortfolioView, allRooms, addRoomsBulk } = useHostel();
  const [mounted, setMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const [hostelId, setHostelId] = useState(activeHostel?.id || hostels[0]?.id || "");
  const [floor, setFloor] = useState(1);
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  const existingNumbersInBranch = useMemo(() => {
    return new Set(
      allRooms
        .filter((r) => r.hostelId === hostelId)
        .map((r) => String(r.number).trim().toLowerCase())
    );
  }, [allRooms, hostelId]);

  const [batches, setBatches] = useState<SharingBatch[]>(() => [
    {
      id: "b1",
      sharing: 2,
      count: 4,
      prefix: "",
      startNumber: getNextStartNumberForFloor(existingNumbersInBranch, 1),
      rent: 8000,
      status: "available",
    },
  ]);

  // Per-room overrides (edited room number or rent) and removed keys
  const [overrides, setOverrides] = useState<Record<string, { number?: string; rent?: number }>>({});
  const [removedKeys, setRemovedKeys] = useState<Set<string>>(new Set());

  const handleFloorChange = (newFloor: number) => {
    const safeFloor = Math.max(0, newFloor);
    setFloor(safeFloor);
    setOverrides({});
    setRemovedKeys(new Set());
    let runningOffset = 0;
    setBatches((prev) =>
      prev.map((b) => {
        const suggested = getNextStartNumberForFloor(existingNumbersInBranch, safeFloor, b.prefix) + runningOffset;
        runningOffset += Math.max(1, b.count);
        return { ...b, startNumber: suggested };
      })
    );
  };

  const addBatch = () => {
    const lastBatch = batches[batches.length - 1];
    const nextStart = lastBatch
      ? lastBatch.startNumber + Math.max(1, lastBatch.count)
      : getNextStartNumberForFloor(existingNumbersInBranch, floor);
    const nextSharing = lastBatch && lastBatch.sharing < 5 ? lastBatch.sharing + 1 : 4;
    const preset = SHARING_PRESETS.find((p) => p.beds === nextSharing);
    setBatches((prev) => [
      ...prev,
      {
        id: `b_${Date.now()}`,
        sharing: nextSharing,
        count: 3,
        prefix: lastBatch?.prefix || "",
        startNumber: nextStart,
        rent: preset?.defaultRent ?? 5500,
        status: "available",
      },
    ]);
  };

  const updateBatch = (id: string, patch: Partial<SharingBatch>) => {
    setBatches((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeBatch = (id: string) => {
    if (batches.length <= 1) return;
    setBatches((prev) => prev.filter((b) => b.id !== id));
  };

  // Generate live preview rooms across all sharing batches
  const previewRooms = useMemo(() => {
    const usedInPreview = new Set<string>();
    const list: GeneratedPreviewRoom[] = [];

    batches.forEach((batch) => {
      const safeCount = Math.min(50, Math.max(1, Number(batch.count) || 1));
      const safeSharing = Math.min(20, Math.max(1, Number(batch.sharing) || 1));
      let cursor = Math.max(1, Number(batch.startNumber) || 1);

      for (let i = 0; i < safeCount; i++) {
        const key = `${batch.id}_${i}`;
        if (removedKeys.has(key)) continue;

        let autoNum = `${batch.prefix}${cursor}`;
        if (skipDuplicates && !overrides[key]?.number) {
          while (
            (existingNumbersInBranch.has(autoNum.toLowerCase()) ||
              usedInPreview.has(autoNum.toLowerCase())) &&
            cursor < batch.startNumber + 500
          ) {
            cursor++;
            autoNum = `${batch.prefix}${cursor}`;
          }
        }
        cursor++;

        const finalNumber = (overrides[key]?.number ?? autoNum).trim();
        const finalRent = overrides[key]?.rent ?? batch.rent;
        const normalizedKey = finalNumber.toLowerCase();

        const isDup =
          !finalNumber ||
          existingNumbersInBranch.has(normalizedKey) ||
          usedInPreview.has(normalizedKey);

        usedInPreview.add(normalizedKey);

        list.push({
          key,
          batchId: batch.id,
          number: finalNumber,
          capacity: safeSharing,
          type: sharingCountToType(safeSharing),
          rent: Math.max(0, Number(finalRent) || 0),
          floor,
          status: batch.status,
          isDuplicate: isDup,
        });
      }
    });

    return list;
  }, [batches, overrides, removedKeys, skipDuplicates, existingNumbersInBranch, floor]);

  const conflictCount = previewRooms.filter((r) => r.isDuplicate).length;
  const totalBeds = previewRooms.reduce((sum, r) => sum + r.capacity, 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostelId) {
      toast.error("Please select a hostel branch");
      return;
    }
    if (previewRooms.length === 0) {
      toast.error("No rooms to create");
      return;
    }
    if (previewRooms.some((r) => !r.number)) {
      toast.error("Every room must have a valid room number");
      return;
    }
    if (previewRooms.some((r) => r.rent <= 0)) {
      toast.error("Every room must have monthly rent greater than 0");
      return;
    }
    if (!skipDuplicates && conflictCount > 0) {
      toast.error("Resolve duplicate room numbers or enable auto-skip");
      return;
    }

    const roomsToCreate = skipDuplicates
      ? previewRooms.filter((r) => !r.isDuplicate)
      : previewRooms;

    if (roomsToCreate.length === 0) {
      toast.error("All generated room numbers already exist in this branch");
      return;
    }

    setSubmitting(true);
    try {
      const result = await addRoomsBulk(
        roomsToCreate.map((r) => ({
          hostelId,
          number: r.number,
          type: r.type,
          capacity: r.capacity,
          rent: r.rent,
          floor: r.floor,
          status: r.status,
        })),
        { skipDuplicates }
      );

      toast.success(`Created ${result.createdCount} room(s) on Floor ${floor}`, {
        description:
          result.skippedNumbers.length > 0
            ? `Skipped ${result.skippedNumbers.length} existing room(s): ${result.skippedNumbers.join(", ")}`
            : `${totalBeds} total beds added and ready for tenant check-in`,
      });
      onClose();
    } catch (err: any) {
      toast.error(err?.message || "Failed to create rooms");
    } finally {
      setSubmitting(false);
    }
  };

  if (!mounted) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm overflow-y-auto p-3 sm:p-6 flex items-center justify-center animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl my-auto bg-card border border-border rounded-2xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0 bg-card">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#0B0B0B] text-[#EEFF2E] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] flex items-center justify-center shrink-0">
              <Layers size={18} />
            </div>
            <div>
              <h3 className="text-base font-semibold leading-none text-foreground">
                Bulk Add Multiple Rooms
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                Quickly create multiple rooms across 1, 2, 3, 4, 5+ sharings in one step
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
            {/* Branch & Floor Row */}
            <div className={`grid grid-cols-1 ${isPortfolioView && hostels.length > 1 ? "sm:grid-cols-2" : ""} gap-3`}>
              {isPortfolioView && hostels.length > 1 && (
                <div>
                  <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 block">
                    Hostel Branch *
                  </label>
                  <select
                    value={hostelId}
                    onChange={(e) => setHostelId(e.target.value)}
                    className={inputCls}
                  >
                    {hostels.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} ({h.city} • {h.code})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 block">
                  Floor Number *
                </label>
                <div className="flex items-center gap-2">
                  {[0, 1, 2, 3, 4].map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => handleFloorChange(f)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-all ${
                        floor === f
                          ? "bg-[#0B0B0B] text-[#EEFF2E] border-[#0B0B0B] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] dark:border-[#EEFF2E]"
                          : "bg-background border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {f === 0 ? "G" : `F${f}`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={99}
                    value={floor}
                    onChange={(e) => handleFloorChange(Number(e.target.value) || 0)}
                    className="w-20 px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground font-semibold focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                    aria-label="Custom floor number"
                  />
                </div>
              </div>
            </div>

            {/* Sharing Batches */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Sharing Groups ({batches.length})
                </span>
                <button
                  type="button"
                  onClick={addBatch}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-xl border border-border bg-muted/60 hover:bg-muted text-foreground transition-colors"
                >
                  <Plus size={13} /> Add Another Sharing Group
                </button>
              </div>

              {batches.map((batch, index) => (
                <div
                  key={batch.id}
                  className="rounded-2xl border border-border bg-muted/20 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[#D97706] dark:text-[#EEFF2E]" />
                      Group {index + 1} • {batch.sharing}-Sharing ({batch.count} room{batch.count === 1 ? "" : "s"})
                    </span>
                    {batches.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeBatch(batch.id)}
                        className="text-xs text-destructive hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 size={12} /> Remove
                      </button>
                    )}
                  </div>

                  {/* Sharing Preset Pills */}
                  <div>
                    <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 block">
                      Select Sharing (Beds / Room)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {SHARING_PRESETS.map((preset) => {
                        const active = batch.sharing === preset.beds;
                        return (
                          <button
                            key={preset.beds}
                            type="button"
                            onClick={() =>
                              updateBatch(batch.id, {
                                sharing: preset.beds,
                                rent: preset.defaultRent,
                              })
                            }
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                              active
                                ? "bg-[#0B0B0B] text-[#EEFF2E] border-[#0B0B0B] dark:bg-[#EEFF2E] dark:text-[#0B0B0B] dark:border-[#EEFF2E] shadow-sm"
                                : "bg-background border-border text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                      <div className="inline-flex items-center gap-1.5 ml-1">
                        <span className="text-[11px] text-muted-foreground">Custom:</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={batch.sharing}
                          onChange={(e) =>
                            updateBatch(batch.id, {
                              sharing: Math.min(20, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-16 px-2.5 py-1 rounded-xl border border-border bg-background text-xs font-semibold text-foreground"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Count, Prefix, Room Numbers, Rent/Bed */}
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          No. of Rooms *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          required
                          value={batch.count}
                          onChange={(e) =>
                            updateBatch(batch.id, {
                              count: Math.min(50, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                          className={inputCls}
                          placeholder="e.g. 4"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          Prefix (Opt.)
                        </label>
                        <input
                          type="text"
                          maxLength={8}
                          placeholder="e.g. A-"
                          value={batch.prefix}
                          onChange={(e) => updateBatch(batch.id, { prefix: e.target.value.trim() })}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          Room Numbers *
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={batch.startNumber}
                          onChange={(e) =>
                            updateBatch(batch.id, {
                              startNumber: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className={inputCls}
                          placeholder="101"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          Rent / Bed (₹) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={batch.rent || ""}
                          onChange={(e) =>
                            updateBatch(batch.id, {
                              rent: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={inputCls}
                          placeholder="8000"
                        />
                      </div>
                    </div>

                    <p className="text-[11px] text-muted-foreground">
                      <span className="font-semibold text-foreground">Example:</span> No. of Rooms ={" "}
                      <span className="font-mono font-semibold text-foreground">4</span> &amp; Room Numbers ={" "}
                      <span className="font-mono font-semibold text-foreground">101</span> → creates{" "}
                      <span className="font-mono font-semibold text-foreground">101, 102, 103, 104</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* Duplicate Toggle + Live Editable Preview */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Live Room Preview ({previewRooms.length} rooms • {totalBeds} beds)
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Click any room number or rent to adjust before creating
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipDuplicates}
                    onChange={(e) => setSkipDuplicates(e.target.checked)}
                    className="rounded border-border w-4 h-4"
                  />
                  <span>Auto-skip existing room numbers</span>
                </label>
              </div>

              {conflictCount > 0 && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600 flex items-center gap-2">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>
                    {conflictCount} room number(s) conflict with existing or duplicate numbers (highlighted in red).
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
                {previewRooms.map((room) => (
                  <div
                    key={room.key}
                    className={`p-3 rounded-xl border text-xs space-y-2 ${
                      room.isDuplicate
                        ? "border-red-500/50 bg-red-500/10"
                        : "border-border bg-background"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-muted text-foreground">
                        {room.capacity}-Sharing
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setRemovedKeys((prev) => {
                            const next = new Set(prev);
                            next.add(room.key);
                            return next;
                          })
                        }
                        className="p-1 rounded-lg text-muted-foreground hover:text-destructive hover:bg-muted transition-colors shrink-0"
                        title="Remove room from batch"
                        aria-label={`Remove room ${room.number}`}
                      >
                        <X size={14} />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          Room No:
                        </label>
                        <input
                          type="text"
                          value={room.number}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [room.key]: { ...prev[room.key], number: e.target.value },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                          aria-label="Room No"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1 block">
                          Rent / Bed (₹):
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={room.rent}
                          onChange={(e) =>
                            setOverrides((prev) => ({
                              ...prev,
                              [room.key]: {
                                ...prev[room.key],
                                rent: Math.max(0, Number(e.target.value) || 0),
                              },
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-card text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] dark:focus:ring-[#EEFF2E]"
                          aria-label="Rent per bed"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-border shrink-0 bg-card flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Floor {floor} •{" "}
              <strong className="text-foreground">
                {previewRooms.length} room{previewRooms.length === 1 ? "" : "s"}
              </strong>{" "}
              • {totalBeds} beds • Est.{" "}
              {formatINR(previewRooms.reduce((s, r) => s + r.rent * r.capacity, 0))}/mo capacity
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-border bg-card text-foreground text-sm font-medium hover:bg-muted transition-colors disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || previewRooms.length === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#EEFF2E] text-[#0B0B0B] text-sm font-semibold hover:brightness-95 active:scale-[0.98] transition-all shadow-sm disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="animate-spin" /> Creating {previewRooms.length} Rooms…
                  </>
                ) : (
                  <>
                    <Check size={16} /> Create {previewRooms.length} Room{previewRooms.length === 1 ? "" : "s"}
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

const inputCls =
  "w-full px-3 py-2 rounded-xl bg-background border border-border text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-[#0B0B0B] focus:border-[#0B0B0B] dark:focus:ring-[#EEFF2E] transition";
