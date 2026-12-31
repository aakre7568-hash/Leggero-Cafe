"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Users,
  ShieldCheck,
  Briefcase,
  CalendarCheck2,
  Clock,
  Wallet,
  KeyRound,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  X,
  UserCheck,
  UserX,
  Plus,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/currency";
import { pushNotification } from "@/lib/notifications";
import { lockPageScroll } from "@/lib/scrollLock";

type Row = Record<string, unknown>;

const money = formatMoney;

export function UsersWorkspace({ onOpenTables }: { onOpenTables: () => void }) {
  const [users, setUsers] = useState<Row[]>([]);
  const [roles, setRoles] = useState<Row[]>([]);
  const [permissions, setPermissions] = useState<Row[]>([]);
  const [rolePermissions, setRolePermissions] = useState<Row[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [today, setToday] = useState<string>("");
  const [employees, setEmployees] = useState<Row[]>([]);
  const [attendance, setAttendance] = useState<Row[]>([]);
  const [salaries, setSalaries] = useState<Row[]>([]);
  const [shifts, setShifts] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Set Password / PIN modal
  const [credUser, setCredUser] = useState<Row | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPin, setNewPin] = useState("");
  const [savingCreds, setSavingCreds] = useState(false);
  const [sectionView, setSectionView] = useState<
    "all" | "users" | "roles" | "attendance" | "payroll"
  >("all");

  // Quick Add Employee modal
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [empFirst, setEmpFirst] = useState("");

  useEffect(() => {
    if (!credUser && !empModalOpen) return;
    return lockPageScroll();
  }, [credUser, empModalOpen]);
  const [empLast, setEmpLast] = useState("");
  const [empTitle, setEmpTitle] = useState("Barista");
  const [empPhone, setEmpPhone] = useState("");
  const [empSalary, setEmpSalary] = useState("500");
  const [savingEmp, setSavingEmp] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [uRes, rRes, pRes, rpRes, eRes, aRes, sRes, shRes] = await Promise.all([
        api.list("users", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("roles", { limit: 100 }).catch(() => ({ data: [] })),
        api.list("permissions", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("role_permissions", { limit: 500 }).catch(() => ({ data: [] })),
        api.list("employees", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("employee_attendance", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("employee_salaries", { limit: 200 }).catch(() => ({ data: [] })),
        api.list("employee_shifts", { limit: 100 }).catch(() => ({ data: [] })),
      ]);
      setUsers(uRes.data || []);
      setRoles(rRes.data || []);
      setPermissions(pRes.data || []);
      setRolePermissions(rpRes.data || []);
      setSelectedRoleId((prev) => prev || (rRes.data?.[0]?.id ? String(rRes.data[0].id) : ""));
      setEmployees(eRes.data || []);
      setAttendance(aRes.data || []);
      setSalaries(sRes.data || []);
      setShifts(shRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load HR data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t0 = window.setTimeout(() => {
      setToday(new Date().toISOString().slice(0, 10));
      void loadAll();
    }, 0);
    return () => window.clearTimeout(t0);
  }, [loadAll]);

  const roleMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const r of roles) map[String(r.id)] = String(r.name ?? "");
    return map;
  }, [roles]);

  const empMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const e of employees) {
      map[String(e.id)] = `${String(e.first_name ?? "")} ${String(e.last_name ?? "")}`.trim();
    }
    return map;
  }, [employees]);

  const todayAttendanceMap = useMemo(() => {
    const map: Record<string, Row> = {};
    if (!today) return map;
    for (const a of attendance) {
      if (String(a.attendance_date ?? "").slice(0, 10) === today) {
        map[String(a.employee_id)] = a;
      }
    }
    return map;
  }, [attendance, today]);

  const activeRolePermIds = useMemo(() => {
    const set = new Set<string>();
    for (const rp of rolePermissions) {
      if (String(rp.role_id) === selectedRoleId) {
        set.add(String(rp.permission_id));
      }
    }
    return set;
  }, [rolePermissions, selectedRoleId]);

  const permissionsByModule = useMemo(() => {
    const groups: Record<string, Row[]> = {};
    for (const p of permissions) {
      const mod = String(p.module || "general");
      if (!groups[mod]) groups[mod] = [];
      groups[mod].push(p);
    }
    return groups;
  }, [permissions]);

  async function toggleRolePermission(roleId: string, permissionId: string) {
    const key = `rp-${roleId}-${permissionId}`;
    setBusyId(key);
    try {
      const exists = rolePermissions.find(
        (rp) => String(rp.role_id) === roleId && String(rp.permission_id) === permissionId
      );
      if (exists) {
        await api.remove("role_permissions", ["role_id", "permission_id"], {
          role_id: roleId,
          permission_id: permissionId,
        });
        setRolePermissions((prev) =>
          prev.filter(
            (rp) => !(String(rp.role_id) === roleId && String(rp.permission_id) === permissionId)
          )
        );
        showToast("Permission removed from role");
      } else {
        const res = await api.create("role_permissions", {
          role_id: roleId,
          permission_id: permissionId,
        });
        setRolePermissions((prev) => [...prev, res.data || { role_id: roleId, permission_id: permissionId }]);
        showToast("Permission granted to role");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update permission");
    } finally {
      setBusyId(null);
    }
  }

  const activeUsersCount = users.filter((u) => u.is_active !== false).length;
  const activeEmpsCount = employees.filter((e) => e.employment_status === "active").length;
  const monthlyPayroll = employees
    .filter((e) => e.employment_status === "active")
    .reduce((sum, e) => sum + (Number(e.base_salary) || 0), 0);
  const pendingSalariesTotal = salaries
    .filter((s) => s.status !== "paid" && s.status !== "cancelled")
    .reduce((sum, s) => sum + (Number(s.net_amount) || 0), 0);

  async function toggleUserActive(user: Row) {
    const id = String(user.id);
    const nextActive = user.is_active === false;
    setBusyId(id);
    try {
      await api.update("users", "id", user, { is_active: nextActive });
      setUsers((prev) =>
        prev.map((u) => (String(u.id) === id ? { ...u, is_active: nextActive } : u))
      );
      showToast(`${String(user.full_name || user.username)} is now ${nextActive ? "active" : "inactive"}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user");
    } finally {
      setBusyId(null);
    }
  }

  async function saveCredentials(e: React.FormEvent) {
    e.preventDefault();
    if (!credUser) return;
    const payload: Record<string, unknown> = {};
    if (newPassword.trim()) payload.password_hash = newPassword.trim();
    if (newPin.trim()) payload.pin_code_hash = newPin.trim();
    if (Object.keys(payload).length === 0) {
      setError("Enter a new password or PIN code to save.");
      return;
    }

    setSavingCreds(true);
    setError(null);
    try {
      await api.update("users", "id", credUser, payload);
      showToast(`Credentials updated for ${String(credUser.full_name || credUser.username)}`);
      pushNotification(
        "Credentials Updated",
        `Updated login password/PIN for ${String(credUser.full_name || credUser.username)}.`,
        "record"
      );
      setCredUser(null);
      setNewPassword("");
      setNewPin("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save credentials");
    } finally {
      setSavingCreds(false);
    }
  }

  async function markAttendance(emp: Row, status: "present" | "late" | "absent") {
    const empId = String(emp.id);
    setBusyId(`att-${empId}`);
    try {
      const existing = todayAttendanceMap[empId];
      if (existing) {
        await api.update("employee_attendance", "id", existing, { status });
      } else {
        await api.create("employee_attendance", {
          employee_id: empId,
          attendance_date: today,
          check_in_at: status === "absent" ? null : new Date().toISOString(),
          status,
        });
      }
      showToast(`Attendance marked: ${empMap[empId]} → ${status}`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save attendance");
    } finally {
      setBusyId(null);
    }
  }

  async function markSalaryPaid(sal: Row) {
    const id = String(sal.id);
    setBusyId(`sal-${id}`);
    try {
      await api.update("employee_salaries", "id", sal, {
        status: "paid",
        paid_at: new Date().toISOString(),
      });
      setSalaries((prev) =>
        prev.map((s) => (String(s.id) === id ? { ...s, status: "paid" } : s))
      );
      showToast("Salary marked as paid");
      pushNotification("Salary Paid", `${money(sal.net_amount)} marked paid.`, "payment");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update salary");
    } finally {
      setBusyId(null);
    }
  }

  async function handleAddEmployee(e: React.FormEvent) {
    e.preventDefault();
    if (!empFirst.trim() || !empLast.trim()) return;
    setSavingEmp(true);
    setError(null);
    try {
      await api.create("employees", {
        employee_code: `EMP-${Date.now().toString().slice(-4)}`,
        first_name: empFirst.trim(),
        last_name: empLast.trim(),
        job_title: empTitle.trim() || "Staff",
        phone: empPhone.trim() || null,
        base_salary: Number(empSalary) || 0,
        employment_status: "active",
      });
      setEmpModalOpen(false);
      setEmpFirst("");
      setEmpLast("");
      setEmpPhone("");
      showToast("Employee added successfully");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add employee");
    } finally {
      setSavingEmp(false);
    }
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 shadow-lg">
          <CheckCircle2 className="h-4 w-4" />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {[
          { label: "Users", value: `${activeUsersCount}/${users.length}`, icon: Users },
          { label: "Roles", value: roles.length, icon: ShieldCheck },
          { label: "Permissions", value: permissions.length, icon: KeyRound },
          { label: "Employees", value: `${activeEmpsCount}/${employees.length}`, icon: Briefcase },
          { label: "Monthly Payroll", value: money(monthlyPayroll), icon: Wallet },
          { label: "Pending Salaries", value: money(pendingSalariesTotal), icon: Clock },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7c6a5c]">
                  {kpi.label}
                </span>
                <Icon className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="mt-2 text-xl font-bold text-[var(--foreground)]">
                {loading ? "…" : kpi.value}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white p-3 shadow-sm">
        <div>
          <div className="text-sm font-bold text-[var(--foreground)]">Users & Employees Workspace</div>
          <div className="text-[11px] text-[#7c6a5c]">Choose the section to manage</div>
        </div>
        <label className="flex items-center gap-2 text-xs font-semibold text-[#4a372a]">
          View
          <select
            value={sectionView}
            onChange={(e) =>
              setSectionView(
                e.target.value as "all" | "users" | "roles" | "attendance" | "payroll"
              )
            }
            className="min-w-52 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-semibold outline-none focus:border-[var(--accent)]"
          >
            <option value="all">All sections</option>
            <option value="users">Users & Login Accounts</option>
            <option value="roles">Roles & Permissions</option>
            <option value="attendance">Employees & Attendance</option>
            <option value="payroll">Salaries & Shifts</option>
          </select>
        </label>
      </div>

      {/* Section 1: Users & Login Credentials */}
      {(sectionView === "all" || sectionView === "users") && (
      <>
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-bold text-[var(--foreground)]">
              Users &amp; Login Accounts
            </h2>
            <p className="text-[11px] text-[#7c6a5c]">
              Set passwords, Cashier/Chef POS PIN codes, and activate or deactivate accounts
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenTables}
              className="rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-semibold text-[#4a372a] hover:bg-[var(--accent-soft)]"
            >
              Manage Tables (8)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAll()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>

        <div className="divide-y divide-[#f0e9df]">
          {users.map((u) => {
            const id = String(u.id);
            const active = u.is_active !== false;
            const roleName = roleMap[String(u.role_id ?? "")] || "No Role";
            const busy = busyId === id;
            return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#fcfaf6]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-sm font-bold text-[var(--accent)]">
                    {String(u.full_name || u.username || "U").slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--foreground)]">
                        {String(u.full_name || u.username)}
                      </span>
                      <span className="rounded-full border border-[var(--border)] bg-[#faf7f2] px-2 py-0.5 text-[10px] font-semibold text-[#4a372a]">
                        {roleName}
                      </span>
                    </div>
                    <div className="truncate text-xs text-[#7c6a5c]">
                      {String(u.email || "")} · @{String(u.username || "")}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCredUser(u);
                      setNewPassword("");
                      setNewPin("");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Password / PIN
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void toggleUserActive(u)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                      active
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                        : "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
                    }`}
                  >
                    {active ? <UserCheck className="h-3.5 w-3.5" /> : <UserX className="h-3.5 w-3.5" />}
                    {active ? "Active" : "Inactive"}
                  </button>
                </div>
              </div>
            );
          })}
          {!loading && users.length === 0 && (
            <div className="px-5 py-10 text-center text-xs text-[#8e7d70]">
              No users yet. Add accounts from Manage Tables.
            </div>
          )}
        </div>
      </section>
      </>
      )}

      {/* Section 2: Roles & Permissions Matrix */}
      {(sectionView === "all" || sectionView === "roles") && (
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <ShieldCheck className="h-4 w-4 text-[var(--accent)]" />
              Roles &amp; Permissions Matrix ({rolePermissions.length} assigned)
            </h2>
            <p className="text-[11px] text-[#7c6a5c]">
              Click a role below to activate or revoke its permissions directly in Supabase
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {roles.map((r) => {
            const rid = String(r.id);
            const selected = rid === selectedRoleId;
            const userCount = users.filter((u) => String(u.role_id ?? "") === rid).length;
            const permCount = rolePermissions.filter((rp) => String(rp.role_id) === rid).length;
            return (
              <button
                key={rid}
                type="button"
                onClick={() => setSelectedRoleId(rid)}
                className={`rounded-xl border p-3.5 text-start transition-all ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] ring-2 ring-[var(--accent)]/20"
                    : "border-[var(--border)] bg-[#faf7f2] hover:bg-white"
                }`}
              >
                <div className="text-sm font-bold text-[var(--foreground)]">
                  {String(r.name)}
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-[#7c6a5c]">
                  {String(r.description || "System role")}
                </div>
                <div className="mt-2 flex items-center justify-between text-[11px] font-semibold text-[var(--accent)]">
                  <span>{userCount} user(s)</span>
                  <span>{permCount}/{permissions.length} perms</span>
                </div>
              </button>
            );
          })}
        </div>

        {selectedRoleId && (
          <div className="mt-5 space-y-4 border-t border-[var(--border)] pt-4">
            <div className="text-xs font-semibold text-[#4a372a]">
              Editing permissions for:{" "}
              <span className="text-[var(--accent)]">{roleMap[selectedRoleId] || "Role"}</span>
            </div>

            {Object.keys(permissionsByModule).length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] bg-[#faf7f2] p-6 text-center text-xs text-[#7c6a5c]">
                No permissions loaded yet. Refresh after seeding.
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {Object.entries(permissionsByModule).map(([modName, modPerms]) => (
                  <div
                    key={modName}
                    className="rounded-xl border border-[var(--border)] bg-[#faf7f2] p-3"
                  >
                    <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                      {modName}
                    </div>
                    <div className="space-y-1.5">
                      {modPerms.map((p) => {
                        const pid = String(p.id);
                        const checked = activeRolePermIds.has(pid);
                        const busy = busyId === `rp-${selectedRoleId}-${pid}`;
                        return (
                          <label
                            key={pid}
                            className={`flex cursor-pointer items-start gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                              checked
                                ? "border-[var(--accent)]/40 bg-white"
                                : "border-transparent hover:bg-white/70"
                            } ${busy ? "opacity-60" : ""}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={busy}
                              onChange={() => void toggleRolePermission(selectedRoleId, pid)}
                              className="mt-0.5 h-3.5 w-3.5 accent-[var(--accent)]"
                            />
                            <div className="min-w-0">
                              <div className="font-mono text-[11px] font-semibold text-[#1a120d]">
                                {String(p.code)}
                              </div>
                              {Boolean(p.description) && (
                                <div className="text-[10px] text-[#7c6a5c]">
                                  {String(p.description)}
                                </div>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
      )}

      {/* Section 3: Employees & Today's Attendance */}
      {(sectionView === "all" || sectionView === "attendance") && (
      <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <CalendarCheck2 className="h-4 w-4 text-[var(--accent)]" />
              Employees &amp; Today&apos;s Attendance ({today})
            </h2>
            <p className="text-[11px] text-[#7c6a5c]">
              Quickly add staff and mark daily check-in status
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEmpModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Employee
          </button>
        </div>

        <div className="divide-y divide-[#f0e9df]">
          {employees.map((emp) => {
            const id = String(emp.id);
            const att = todayAttendanceMap[id];
            const attStatus = att ? String(att.status) : "unmarked";
            const busy = busyId === `att-${id}`;
            return (
              <div
                key={id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#fcfaf6]"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-[var(--foreground)]">
                      {String(emp.first_name)} {String(emp.last_name)}
                    </span>
                    <span className="rounded-md bg-[#f3ede3] px-2 py-0.5 font-mono text-[10px] text-[#6f4e37]">
                      {String(emp.employee_code)}
                    </span>
                  </div>
                  <div className="text-xs text-[#7c6a5c]">
                    {String(emp.job_title)} · Base Salary: {money(emp.base_salary)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(["present", "late", "absent"] as const).map((st) => {
                    const active = attStatus === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={busy}
                        onClick={() => void markAttendance(emp, st)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold capitalize transition-colors ${
                          active
                            ? st === "present"
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : st === "late"
                              ? "border-amber-500 bg-amber-500 text-white"
                              : "border-rose-600 bg-rose-600 text-white"
                            : "border-[var(--border)] bg-white text-[#4a372a] hover:bg-[var(--accent-soft)]"
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {!loading && employees.length === 0 && (
            <div className="px-5 py-10 text-center text-xs text-[#8e7d70]">
              No employees added yet. Click <strong>Add Employee</strong> above.
            </div>
          )}
        </div>
      </section>
      )}

      {/* Section 4: Salaries & Shifts */}
      {(sectionView === "all" || sectionView === "payroll") && (
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
          <div className="border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <Wallet className="h-4 w-4 text-[var(--accent)]" />
              Recent Salaries ({salaries.length})
            </h2>
          </div>
          <div className="divide-y divide-[#f0e9df]">
            {salaries.slice(0, 6).map((sal) => {
              const id = String(sal.id);
              const isPaid = sal.status === "paid";
              return (
                <div key={id} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
                  <div>
                    <div className="font-semibold text-[var(--foreground)]">
                      {empMap[String(sal.employee_id)] || "Employee"}
                    </div>
                    <div className="text-[11px] text-[#7c6a5c]">
                      {String(sal.period_start)} → {String(sal.period_end)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[var(--accent)]">{money(sal.net_amount)}</span>
                    {!isPaid ? (
                      <button
                        type="button"
                        disabled={busyId === `sal-${id}`}
                        onClick={() => void markSalaryPaid(sal)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                      >
                        Mark Paid
                      </button>
                    ) : (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Paid
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            {!loading && salaries.length === 0 && (
              <div className="px-5 py-8 text-center text-xs text-[#8e7d70]">
                No salary records yet.
              </div>
            )}
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-sm">
          <div className="border-b border-[var(--border)] bg-[var(--accent-soft)]/50 px-5 py-3.5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--foreground)]">
              <Clock className="h-4 w-4 text-[var(--accent)]" />
              Scheduled Shifts ({shifts.length})
            </h2>
          </div>
          <div className="divide-y divide-[#f0e9df]">
            {shifts.slice(0, 6).map((sh) => (
              <div key={String(sh.id)} className="flex items-center justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <div className="font-semibold text-[var(--foreground)]">
                    {empMap[String(sh.employee_id)] || "Employee"}
                  </div>
                  <div className="text-[11px] text-[#7c6a5c]">
                    {String(sh.shift_date)} · {String(sh.start_time)} – {String(sh.end_time)}
                  </div>
                </div>
                <span className="rounded-full border border-[var(--border)] bg-[#faf7f2] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#4a372a]">
                  {String(sh.status ?? "scheduled")}
                </span>
              </div>
            ))}
            {!loading && shifts.length === 0 && (
              <div className="px-5 py-8 text-center text-xs text-[#8e7d70]">
                No shifts scheduled yet.
              </div>
            )}
          </div>
        </section>
      </div>
      )}

      {/* Set Password / POS PIN Modal */}
      {credUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={saveCredentials}
            className="w-full max-w-sm overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/60 px-5 py-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--foreground)]">
                  Set Password / POS PIN
                </h3>
                <p className="text-[11px] text-[#7c6a5c]">
                  {String(credUser.full_name || credUser.username)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCredUser(null)}
                className="rounded-lg p-1 text-[#7c6a5c] hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-sm">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  New Login Password
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Leave blank to keep current"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Cashier / Kitchen PIN (4–6 digits)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="e.g. 1234"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2.5 font-mono font-bold outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[var(--border)] bg-[#faf7f2] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setCredUser(null)}
                className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingCreds}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savingCreds ? "Saving..." : "Save Credentials"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Quick Add Employee Modal */}
      {empModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]">
          <form
            onSubmit={handleAddEmployee}
            className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border)] bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--accent-soft)]/60 px-5 py-4">
              <h3 className="text-sm font-bold text-[var(--foreground)]">Add Employee</h3>
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-lg p-1 text-[#7c6a5c] hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid gap-3.5 p-5 text-sm sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  First Name *
                </label>
                <input
                  required
                  value={empFirst}
                  onChange={(e) => setEmpFirst(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Last Name *
                </label>
                <input
                  required
                  value={empLast}
                  onChange={(e) => setEmpLast(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Job Title
                </label>
                <input
                  value={empTitle}
                  onChange={(e) => setEmpTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Phone
                </label>
                <input
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 outline-none focus:border-[var(--accent)]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#4a372a]">
                  Base Monthly Salary (IQD)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={empSalary}
                  onChange={(e) => setEmpSalary(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 font-bold outline-none focus:border-[var(--accent)]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-[var(--border)] bg-[#faf7f2] px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEmpModalOpen(false)}
                className="rounded-xl border border-[var(--border)] bg-white px-4 py-2 text-xs font-semibold text-[#4a372a]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingEmp}
                className="rounded-xl bg-[var(--accent)] px-5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savingEmp ? "Saving..." : "Add Employee"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
