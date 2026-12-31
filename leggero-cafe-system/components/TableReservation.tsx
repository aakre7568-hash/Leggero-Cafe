"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Check, Clock3, Users, X } from "lucide-react";
import { api } from "@/lib/api";
import { lockPageScroll } from "@/lib/scrollLock";

type Row = Record<string, unknown>;

interface TableReservationProps {
  open: boolean;
  onClose: () => void;
}

const TIME_SLOTS = [
  "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00", "14:30",
  "15:00", "15:30", "16:00", "16:30", "17:00", "17:30", "18:00", "18:30",
  "19:00", "19:30", "20:00", "20:30", "21:00", "21:30", "22:00", "22:30", "23:00",
];

function toDateInput(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10);
}

function localDateTime(date: string, time: string) {
  return new Date(`${date}T${time}:00`);
}

export function TableReservation({ open, onClose }: TableReservationProps) {
  const [tables, setTables] = useState<Row[]>([]);
  const [reservations, setReservations] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [partySize, setPartySize] = useState(2);
  const [selectedTableId, setSelectedTableId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestPhone, setGuestPhone] = useState("");

  useEffect(() => {
    if (!open) return;
    return lockPageScroll();
  }, [open]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setNow(Date.now());
      setDate((current) => current || toDateInput(new Date()));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.all([
      api.list("dining_tables", { limit: 200, orderBy: "table_number", order: "asc" }),
      api.list("table_reservations", { limit: 500, orderBy: "reserved_for", order: "asc" }).catch(() => ({ data: [] })),
    ])
      .then(([tableRes, reservationRes]) => {
        if (!active) return;
        setTables((tableRes.data || []).filter((table) => table.is_active !== false));
        setReservations(reservationRes.data || []);
      })
      .catch((err) => active && setError(err instanceof Error ? err.message : "Failed to load tables"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [open]);

  const reservationOverlapsSlot = (reservation: Row, slotStart: Date) => {
    const reservedAt = new Date(String(reservation.reserved_for));
    if (Number.isNaN(reservedAt.getTime())) return false;
    const duration = (Number(reservation.duration_minutes) || 90) * 60_000;
    const slotEnd = slotStart.getTime() + 90 * 60_000;
    return reservedAt.getTime() < slotEnd && reservedAt.getTime() + duration > slotStart.getTime();
  };

  const availableSlots = useMemo(() => {
    if (!date) return [];
    return TIME_SLOTS.filter((slot) => {
      const slotStart = localDateTime(date, slot);
      if (slotStart.getTime() <= now) return false;
      return tables.some((table) => {
        const capacity = Number(table.capacity) || 0;
        const status = String(table.status ?? "available").toLowerCase();
        if (table.is_active === false || capacity < partySize || ["occupied", "cleaning", "inactive"].includes(status)) return false;
        return !reservations.some((reservation) => {
          if (String(reservation.table_id) !== String(table.id)) return false;
          if (["cancelled", "completed", "no_show"].includes(String(reservation.status).toLowerCase())) return false;
          return reservationOverlapsSlot(reservation, slotStart);
        });
      });
    });
  }, [date, now, partySize, reservations, tables]);

  const availableTables = useMemo(() => {
    if (!date || !time) return [];
    const slotStart = localDateTime(date, time);
    return tables.filter((table) => {
      const capacity = Number(table.capacity) || 0;
      const status = String(table.status ?? "available").toLowerCase();
      if (table.is_active === false || capacity < partySize || ["occupied", "cleaning", "inactive"].includes(status)) return false;
      return !reservations.some((reservation) => {
        if (String(reservation.table_id) !== String(table.id)) return false;
        if (["cancelled", "completed", "no_show"].includes(String(reservation.status).toLowerCase())) return false;
        return reservationOverlapsSlot(reservation, slotStart);
      });
    });
  }, [date, partySize, reservations, tables, time]);

  async function submitReservation() {
    setError("");
    setSuccess("");
    if (!time || !selectedTableId || !guestName.trim()) {
      setError("Please choose an available time, table, and enter your name.");
      return;
    }
    setSubmitting(true);
    const table = tables.find((item) => String(item.id) === selectedTableId);
    try {
      await api.create("table_reservations", {
        branch_id: table?.branch_id ?? null,
        table_id: selectedTableId,
        guest_name: guestName.trim(),
        guest_phone: guestPhone.trim() || null,
        party_size: partySize,
        reserved_for: localDateTime(date, time).toISOString(),
        duration_minutes: 90,
        status: "pending",
        notes: "Created from digital menu",
      });
      setSuccess("Your table request has been submitted.");
      setReservations((current) => [
        ...current,
        {
          table_id: selectedTableId,
          reserved_for: localDateTime(date, time).toISOString(),
          duration_minutes: 90,
          status: "pending",
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reservation failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end justify-center bg-[#160f0b]/70 p-0 backdrop-blur-md sm:items-center sm:p-5">
      <div className="reservation-scroll max-h-[96vh] w-full max-w-6xl overflow-y-auto rounded-t-[2rem] border border-white/15 bg-[#f7f3ec] shadow-2xl sm:rounded-[2rem]">
        <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#dfd3c4] bg-[#f7f3ec]/95 px-5 py-4 backdrop-blur-xl sm:px-7">
          <div>
            <p className="text-[10px] font-black uppercase tracking-[0.24em] text-[#9a6c45]">Leggero Experience</p>
            <h2 className="mt-1 text-xl font-black text-[#241711] sm:text-2xl">Choose your table</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close reservation" className="rounded-full border border-[#d8cbbb] bg-white p-2.5 text-[#4a372a] hover:bg-[#efe7dc]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid lg:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="space-y-5 border-b border-[#dfd3c4] bg-white p-5 sm:p-7 lg:border-b-0 lg:border-r">
            <label className="block space-y-2">
              <span className="text-xs font-bold text-[#594536]">Date</span>
              <div className="relative">
                <CalendarDays className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a6c45]" />
                <input type="date" value={date} onChange={(event) => { setDate(event.target.value); setTime(""); setSelectedTableId(""); }} className="w-full rounded-xl border border-[#d9cdbd] py-3 pl-10 pr-3 text-sm text-[#241711] outline-none focus:border-[#9a6c45]" />
              </div>
            </label>

            <label className="block space-y-2">
              <span className="text-xs font-bold text-[#594536]">Guests</span>
              <div className="grid grid-cols-4 gap-2">
                {[2, 4, 6, 8].map((size) => (
                  <button key={size} type="button" onClick={() => { setPartySize(size); setTime(""); setSelectedTableId(""); }} className={`rounded-xl border py-2.5 text-sm font-bold ${partySize === size ? "border-[#795137] bg-[#795137] text-white" : "border-[#d9cdbd] bg-[#faf8f4] text-[#594536]"}`}>
                    {size}
                  </button>
                ))}
              </div>
            </label>

            <div className="space-y-2">
              <span className="text-xs font-bold text-[#594536]">Available times</span>
              {loading ? (
                <div className="text-xs text-[#806d5d]">Loading availability...</div>
              ) : availableSlots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#d9cdbd] px-3 py-5 text-center text-xs text-[#806d5d]">No available times for this date and party size.</div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {availableSlots.map((slot) => (
                    <button key={slot} type="button" onClick={() => { setTime(slot); setSelectedTableId(""); }} className={`rounded-xl border py-2 text-xs font-bold ${time === slot ? "border-[#795137] bg-[#795137] text-white" : "border-[#d9cdbd] bg-[#faf8f4] text-[#594536] hover:border-[#9a6c45]"}`}>
                      {slot}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>

          <section className="min-w-0 p-4 sm:p-7">
            <div className="mb-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#9a6c45]">Floor view</p>
                <p className="mt-1 text-sm text-[#806d5d]">{time ? `${time} · ${availableTables.length} tables available` : "Select an available time"}</p>
              </div>
              {time && <div className="hidden items-center gap-1 text-xs text-[#806d5d] sm:flex"><Clock3 className="h-3.5 w-3.5" /> 90 min</div>}
            </div>

            <div className="reservation-floor relative min-h-[430px] overflow-hidden rounded-[2rem] border border-[#d5c5b2] bg-[#d9cbb8] p-5 shadow-inner">
              <div className="absolute inset-0 opacity-35 [background-image:linear-gradient(30deg,#bba991_12%,transparent_12.5%,transparent_87%,#bba991_87.5%,#bba991),linear-gradient(150deg,#bba991_12%,transparent_12.5%,transparent_87%,#bba991_87.5%,#bba991)] [background-size:42px_74px]" />
              <div className="relative grid min-h-[390px] grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3">
                {tables.map((table, index) => {
                  const id = String(table.id);
                  const available = availableTables.some((item) => String(item.id) === id);
                  const selected = selectedTableId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={!time || !available}
                      onClick={() => setSelectedTableId(id)}
                      className={`reservation-table relative mx-auto flex h-28 w-28 items-center justify-center rounded-full border-[10px] transition-all duration-300 sm:h-32 sm:w-32 ${
                        selected ? "border-[#d8b16a] -translate-y-3 scale-105 shadow-[0_25px_35px_rgba(44,29,19,.35)]" :
                        available ? "border-[#8a6548] shadow-[0_18px_20px_rgba(44,29,19,.28)] hover:-translate-y-2" :
                        "border-[#91877d] opacity-35 grayscale"
                      }`}
                      style={{ background: selected ? "#fff3dc" : "#b98d62", transform: `rotateX(${selected ? 18 : 12}deg) rotateZ(${index % 2 ? -2 : 2}deg)` }}
                    >
                      <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-white/45 bg-[#6d4a34] text-sm font-black text-white shadow-inner">
                        {String(table.table_number)}
                      </span>
                      {selected && <Check className="absolute -right-2 -top-2 h-7 w-7 rounded-full bg-emerald-500 p-1.5 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            {time && availableTables.length > 0 && (
              <div className="mt-5 grid gap-3 rounded-2xl border border-[#dfd3c4] bg-white p-4 sm:grid-cols-[1fr_1fr_auto]">
                <input value={guestName} onChange={(event) => setGuestName(event.target.value)} placeholder="Your name" className="rounded-xl border border-[#d9cdbd] px-3 py-3 text-sm outline-none focus:border-[#9a6c45]" />
                <input value={guestPhone} onChange={(event) => setGuestPhone(event.target.value)} placeholder="Phone (optional)" className="rounded-xl border border-[#d9cdbd] px-3 py-3 text-sm outline-none focus:border-[#9a6c45]" />
                <button type="button" disabled={submitting || !selectedTableId} onClick={() => void submitReservation()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#795137] px-5 py-3 text-sm font-black text-white hover:bg-[#65402b] disabled:cursor-not-allowed disabled:opacity-40">
                  <Users className="h-4 w-4" />
                  {submitting ? "Booking..." : "Reserve"}
                </button>
              </div>
            )}
            {error && <p className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p>}
            {success && <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{success}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}
