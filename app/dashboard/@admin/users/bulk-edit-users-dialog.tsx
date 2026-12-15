"use client";

import { useEffect, useMemo, useState } from "react";
import { Batch } from "@/lib/api/batch";
import {
  updateUsersWithPatchBulk,
  UpdateUsersBulkResponse,
} from "@/lib/api/user";
import { useDepartments } from "@/lib/departments";
import {
  BulkUpdateUserPatch,
  Department,
  Gender,
  ParentRelation,
  User,
  UserRole,
} from "@/lib/types/UserTypes";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Loader2,
  Users,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

const STAFF_ROLES = new Set<UserRole>([
  "teacher",
  "hod",
  "principal",
  "staff",
  "admin",
]);

const ROLES: Array<{ value: UserRole; label: string }> = [
  { value: "student", label: "Student" },
  { value: "teacher", label: "Teacher" },
  { value: "parent", label: "Parent" },
  { value: "hod", label: "HOD" },
  { value: "principal", label: "Principal" },
  { value: "staff", label: "Staff" },
  { value: "admin", label: "Admin" },
];

const FALLBACK_DEPARTMENTS = ["CSE", "ECE", "IT", "GEN"];

type FieldKey =
  | "batch"
  | "department"
  | "adm_year"
  | "designation"
  | "date_of_joining"
  | "relation"
  | "role"
  | "gender";

interface BulkEditUsersDialogProps {
  users: User[];
  batches: Batch[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRemoveUser?: (userId: string) => void;
  onSuccess?: (succeededUserIds: string[]) => void;
  initialFocusField?: "batch" | null;
}

export function BulkEditUsersDialog({
  users,
  batches,
  open,
  onOpenChange,
  onRemoveUser,
  onSuccess,
  initialFocusField = null,
}: BulkEditUsersDialogProps) {
  const configuredDepts = useDepartments();
  const departmentOptions = useMemo(() => {
    if (configuredDepts.length > 0) {
      return configuredDepts.map((d) => ({ value: d.code, label: `${d.code} — ${d.name}` }));
    }
    return FALLBACK_DEPARTMENTS.map((code) => ({ value: code, label: code }));
  }, [configuredDepts]);

  const [enabled, setEnabled] = useState<Record<FieldKey, boolean>>({
    batch: false,
    department: false,
    adm_year: false,
    designation: false,
    date_of_joining: false,
    relation: false,
    role: false,
    gender: false,
  });

  const [batchId, setBatchId] = useState<string>("");
  const [syncFromBatch, setSyncFromBatch] = useState<boolean>(true);
  const [department, setDepartment] = useState<Department | "">("");
  const [admYear, setAdmYear] = useState<string>("");
  const [designation, setDesignation] = useState<string>("");
  const [dateOfJoining, setDateOfJoining] = useState<string>("");
  const [relation, setRelation] = useState<ParentRelation | "">("");
  const [role, setRole] = useState<UserRole | "">("");
  const [gender, setGender] = useState<Gender | "">("");

  const [showUserList, setShowUserList] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpdateUsersBulkResponse["data"] | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  const resetState = (focusBatch: boolean) => {
    setEnabled({
      batch: focusBatch,
      department: false,
      adm_year: false,
      designation: false,
      date_of_joining: false,
      relation: false,
      role: false,
      gender: false,
    });
    setBatchId("");
    setSyncFromBatch(true);
    setDepartment("");
    setAdmYear("");
    setDesignation("");
    setDateOfJoining("");
    setRelation("");
    setRole("");
    setGender("");
    setShowUserList(false);
    setIsSubmitting(false);
    setProgress({ completed: 0, total: 0 });
    setError(null);
    setResult(null);
    setResultMessage(null);
  };

  useEffect(() => {
    if (open) {
      resetState(initialFocusField === "batch");
    }
  }, [open, initialFocusField]);

  const sortedBatches = useMemo(
    () =>
      [...batches].sort((a, b) => {
        if (b.adm_year !== a.adm_year) return b.adm_year - a.adm_year;
        return a.name.localeCompare(b.name);
      }),
    [batches]
  );

  const selectedBatch = useMemo(
    () => batches.find((b) => b._id === batchId),
    [batches, batchId]
  );

  const roleBreakdown = useMemo(() => {
    const counts = new Map<UserRole, number>();
    for (const u of users) {
      counts.set(u.role, (counts.get(u.role) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [users]);

  const targetRoleOverride = enabled.role && role ? role : null;
  const hasStudents = useMemo(
    () =>
      targetRoleOverride === "student" ||
      users.some((u) => (targetRoleOverride ?? u.role) === "student"),
    [users, targetRoleOverride]
  );
  const hasStaff = useMemo(
    () =>
      (targetRoleOverride ? STAFF_ROLES.has(targetRoleOverride) : false) ||
      users.some((u) => STAFF_ROLES.has(targetRoleOverride ?? u.role)),
    [users, targetRoleOverride]
  );
  const hasParents = useMemo(
    () =>
      targetRoleOverride === "parent" ||
      users.some((u) => (targetRoleOverride ?? u.role) === "parent"),
    [users, targetRoleOverride]
  );

  const toggleField = (key: FieldKey, value?: boolean) => {
    setEnabled((prev) => ({
      ...prev,
      [key]: value !== undefined ? value : !prev[key],
    }));
    setError(null);
  };

  const handleBatchSelect = (nextBatchId: string) => {
    setBatchId(nextBatchId);
    const chosen = batches.find((b) => b._id === nextBatchId);
    if (chosen && syncFromBatch) {
      setDepartment(chosen.department);
      setAdmYear(String(chosen.adm_year));
    }
  };

  const handleSyncToggle = (checked: boolean) => {
    setSyncFromBatch(checked);
    if (checked && selectedBatch) {
      setDepartment(selectedBatch.department);
      setAdmYear(String(selectedBatch.adm_year));
    } else if (!checked) {
      if (!enabled.department) setDepartment("");
      if (!enabled.adm_year) setAdmYear("");
    }
  };

  const activeFieldCount = useMemo(() => {
    let count = Object.values(enabled).filter(Boolean).length;
    if (enabled.batch && syncFromBatch && selectedBatch) {
      if (!enabled.department) count += 1;
      if (!enabled.adm_year) count += 1;
    }
    return count;
  }, [enabled, syncFromBatch, selectedBatch]);

  const validatePatchConfig = () => {
    if (users.length === 0) {
      setError("Select at least one user to edit.");
      return null;
    }

    const effectiveBatchSync = enabled.batch && syncFromBatch && Boolean(selectedBatch);

    const anyEnabled = Object.values(enabled).some(Boolean);
    if (!anyEnabled) {
      setError("Enable at least one field to update.");
      return null;
    }

    if (enabled.batch && !batchId) {
      setError("Select a target batch.");
      return null;
    }

    const effectiveDept = enabled.department
      ? department
      : effectiveBatchSync
        ? selectedBatch?.department
        : "";
    if ((enabled.department || effectiveBatchSync) && !effectiveDept) {
      setError("Select a department.");
      return null;
    }

    const effectiveAdmYearStr = enabled.adm_year
      ? admYear.trim()
      : effectiveBatchSync && selectedBatch
        ? String(selectedBatch.adm_year)
        : "";
    let parsedAdmYear: number | undefined;
    if (enabled.adm_year || effectiveBatchSync) {
      if (!effectiveAdmYearStr) {
        setError("Enter a valid admission year.");
        return null;
      }
      const n = Number.parseInt(effectiveAdmYearStr, 10);
      if (Number.isNaN(n) || n < 1950 || n > 2100) {
        setError("Admission year must be a valid 4-digit year.");
        return null;
      }
      parsedAdmYear = n;
    }

    if (enabled.designation && !designation.trim()) {
      setError("Enter a designation.");
      return null;
    }

    if (enabled.date_of_joining && !dateOfJoining) {
      setError("Select a date of joining.");
      return null;
    }

    if (enabled.relation && !relation) {
      setError("Select a parent relation.");
      return null;
    }

    if (enabled.role && !role) {
      setError("Select a target role.");
      return null;
    }

    if (enabled.gender && !gender) {
      setError("Select a gender.");
      return null;
    }

    const buildPatchForUser = (user: User): BulkUpdateUserPatch | null => {
      const targetRole = enabled.role && role ? role : user.role;
      const patch: BulkUpdateUserPatch = {};
      const profilePatch: NonNullable<BulkUpdateUserPatch["profile"]> = {};

      if (enabled.role && role) patch.role = role;
      if (enabled.gender && gender) patch.gender = gender;

      if (targetRole === "student") {
        if (enabled.batch && batchId) profilePatch.batch = batchId;
        if ((enabled.department || effectiveBatchSync) && effectiveDept) {
          profilePatch.department = effectiveDept;
        }
        if ((enabled.adm_year || effectiveBatchSync) && parsedAdmYear !== undefined) {
          profilePatch.adm_year = parsedAdmYear;
        }
      } else if (STAFF_ROLES.has(targetRole)) {
        if (enabled.department && department) {
          profilePatch.department = department;
        }
        if (enabled.designation && designation.trim()) {
          profilePatch.designation = designation.trim();
        }
        if (enabled.date_of_joining && dateOfJoining) {
          profilePatch.date_of_joining = dateOfJoining;
        }
      } else if (targetRole === "parent") {
        if (enabled.relation && relation) {
          profilePatch.relation = relation;
        }
      }

      if (Object.keys(profilePatch).length > 0) {
        patch.profile = profilePatch;
      }

      const hasAnyPatch =
        patch.role !== undefined ||
        patch.gender !== undefined ||
        (patch.profile !== undefined && Object.keys(patch.profile).length > 0);

      return hasAnyPatch ? patch : null;
    };

    const applicableUsers = users.filter((u) => buildPatchForUser(u) !== null);
    if (applicableUsers.length === 0) {
      setError("None of the enabled fields apply to the currently selected user role(s).");
      return null;
    }

    return { applicableUsers, buildPatchForUser };
  };

  const handleSubmit = async () => {
    const config = validatePatchConfig();
    if (!config) return;

    try {
      setError(null);
      setResult(null);
      setResultMessage(null);
      setIsSubmitting(true);
      setProgress({ completed: 0, total: config.applicableUsers.length });

      const response = await updateUsersWithPatchBulk(
        config.applicableUsers,
        config.buildPatchForUser,
        {
          concurrency: 5,
          onProgress: (completed, total) => setProgress({ completed, total }),
        }
      );

      setResult(response.data);
      setResultMessage(response.message);

      const succeededIds = response.data.success.map((s) => s.userId);
      if (succeededIds.length > 0 && onSuccess) {
        onSuccess(succeededIds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk update failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const progressPercent =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const succeededCount = result?.success.length ?? 0;
  const failedCount = result?.failed.length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSubmitting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-3xl w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {initialFocusField === "batch" ? (
              <ArrowRightLeft className="h-5 w-5" />
            ) : (
              <Users className="h-5 w-5" />
            )}
            {result
              ? "Bulk Edit Summary"
              : initialFocusField === "batch"
                ? `Move ${users.length} User(s) to Batch`
                : `Bulk Edit ${users.length} Selected User(s)`}
          </DialogTitle>
          <DialogDescription>
            {result
              ? "Review the update results below."
              : "Check only the fields you want to change. Unchecked fields remain untouched and each user's full profile is fetched and merged safely before updating."}
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {result && (
          <Alert
            variant={failedCount > 0 && succeededCount === 0 ? "destructive" : undefined}
            className={
              failedCount === 0
                ? "border-green-500 bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100"
                : succeededCount > 0
                  ? "bg-muted/50"
                  : undefined
            }
          >
            {failedCount > 0 ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <AlertDescription className="ml-2 space-y-1">
              <div className="font-medium">{resultMessage}</div>
              <div>
                Completed: {succeededCount} succeeded, {failedCount} failed.
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Selected Users Pill Summary */}
        {!result && (
          <div className="rounded-lg border bg-muted/20 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{users.length} selected:</span>
                {roleBreakdown.map(([r, count]) => (
                  <Badge key={r} variant="secondary" className="capitalize">
                    {count} {r}
                    {count > 1 ? "s" : ""}
                  </Badge>
                ))}
              </div>
              {users.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setShowUserList((prev) => !prev)}
                >
                  {showUserList ? "Hide list" : "Review users"}
                </Button>
              )}
            </div>

            {showUserList && (
              <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 pt-2 border-t">
                {users.map((u) => (
                  <Badge
                    key={u._id}
                    variant="outline"
                    className="gap-1.5 pr-1 font-normal"
                  >
                    <span>{u.name}</span>
                    <span className="text-[10px] text-muted-foreground">({u.role})</span>
                    {onRemoveUser && !isSubmitting && (
                      <button
                        type="button"
                        onClick={() => onRemoveUser(u._id)}
                        className="rounded-full hover:bg-muted p-0.5"
                        aria-label={`Remove ${u.name}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Field Patch Controls */}
        {!result && (
          <div className="space-y-5">
            {hasStudents && (
              <div className="space-y-3 rounded-lg border p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">
                    Student Batch &amp; Academic Fields
                  </h4>
                  {roleBreakdown.length > 1 && (
                    <span className="text-xs text-muted-foreground">
                      Applies to students only
                    </span>
                  )}
                </div>

                {/* Batch / Move between batches */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="bulk-enable-batch"
                      checked={enabled.batch}
                      onCheckedChange={(c) => toggleField("batch", Boolean(c))}
                      disabled={isSubmitting}
                    />
                    <Label
                      htmlFor="bulk-enable-batch"
                      className="font-medium cursor-pointer"
                    >
                      Move to Batch
                    </Label>
                  </div>
                  <div className={cn("pl-6 space-y-2", !enabled.batch && "opacity-50")}>
                    <Select
                      value={batchId}
                      onValueChange={handleBatchSelect}
                      disabled={!enabled.batch || isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select target batch..." />
                      </SelectTrigger>
                      <SelectContent>
                        {sortedBatches.map((b) => (
                          <SelectItem key={b._id} value={b._id}>
                            {b.name} ({b.adm_year} · {b.department} · Sem {b.sem})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    {enabled.batch && (
                      <div className="flex items-center gap-2 pt-1">
                        <Checkbox
                          id="bulk-sync-batch-meta"
                          checked={syncFromBatch}
                          onCheckedChange={(c) => handleSyncToggle(Boolean(c))}
                          disabled={isSubmitting}
                        />
                        <Label
                          htmlFor="bulk-sync-batch-meta"
                          className="text-xs text-muted-foreground font-normal cursor-pointer"
                        >
                          Also sync Department &amp; Admission Year from selected batch
                          {selectedBatch
                            ? ` (${selectedBatch.department}, ${selectedBatch.adm_year})`
                            : ""}
                        </Label>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="bulk-enable-adm-year"
                        checked={enabled.adm_year}
                        onCheckedChange={(c) => toggleField("adm_year", Boolean(c))}
                        disabled={isSubmitting}
                      />
                      <Label
                        htmlFor="bulk-enable-adm-year"
                        className="font-medium cursor-pointer"
                      >
                        Admission Year
                      </Label>
                    </div>
                    <div className={cn("pl-6", !enabled.adm_year && "opacity-50")}>
                      <Input
                        type="number"
                        placeholder="e.g. 2025"
                        value={admYear}
                        onChange={(e) => setAdmYear(e.target.value)}
                        disabled={!enabled.adm_year || isSubmitting}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(hasStudents || hasStaff) && (
              <div className="space-y-3 rounded-lg border p-4">
                <h4 className="text-sm font-semibold">Department &amp; Staff Fields</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <Checkbox
                        id="bulk-enable-department"
                        checked={enabled.department}
                        onCheckedChange={(c) => toggleField("department", Boolean(c))}
                        disabled={isSubmitting}
                      />
                      <Label
                        htmlFor="bulk-enable-department"
                        className="font-medium cursor-pointer"
                      >
                        Department
                      </Label>
                    </div>
                    <div className={cn("pl-6", !enabled.department && "opacity-50")}>
                      <Select
                        value={department}
                        onValueChange={(v) => setDepartment(v)}
                        disabled={!enabled.department || isSubmitting}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select department..." />
                        </SelectTrigger>
                        <SelectContent>
                          {departmentOptions.map((dept) => (
                            <SelectItem key={dept.value} value={dept.value}>
                              {dept.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {hasStaff && (
                    <>
                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id="bulk-enable-designation"
                            checked={enabled.designation}
                            onCheckedChange={(c) =>
                              toggleField("designation", Boolean(c))
                            }
                            disabled={isSubmitting}
                          />
                          <Label
                            htmlFor="bulk-enable-designation"
                            className="font-medium cursor-pointer"
                          >
                            Designation
                          </Label>
                        </div>
                        <div
                          className={cn("pl-6", !enabled.designation && "opacity-50")}
                        >
                          <Input
                            placeholder="e.g. Assistant Professor"
                            value={designation}
                            onChange={(e) => setDesignation(e.target.value)}
                            disabled={!enabled.designation || isSubmitting}
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id="bulk-enable-doj"
                            checked={enabled.date_of_joining}
                            onCheckedChange={(c) =>
                              toggleField("date_of_joining", Boolean(c))
                            }
                            disabled={isSubmitting}
                          />
                          <Label
                            htmlFor="bulk-enable-doj"
                            className="font-medium cursor-pointer"
                          >
                            Date of Joining
                          </Label>
                        </div>
                        <div
                          className={cn(
                            "pl-6",
                            !enabled.date_of_joining && "opacity-50"
                          )}
                        >
                          <Input
                            type="date"
                            value={dateOfJoining}
                            onChange={(e) => setDateOfJoining(e.target.value)}
                            disabled={!enabled.date_of_joining || isSubmitting}
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {hasParents && (
              <div className="space-y-3 rounded-lg border p-4">
                <h4 className="text-sm font-semibold">Parent Fields</h4>
                <div className="space-y-2 max-w-xs">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="bulk-enable-relation"
                      checked={enabled.relation}
                      onCheckedChange={(c) => toggleField("relation", Boolean(c))}
                      disabled={isSubmitting}
                    />
                    <Label
                      htmlFor="bulk-enable-relation"
                      className="font-medium cursor-pointer"
                    >
                      Relation
                    </Label>
                  </div>
                  <div className={cn("pl-6", !enabled.relation && "opacity-50")}>
                    <Select
                      value={relation}
                      onValueChange={(v) => setRelation(v as ParentRelation)}
                      disabled={!enabled.relation || isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select relation..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="mother">Mother</SelectItem>
                        <SelectItem value="father">Father</SelectItem>
                        <SelectItem value="guardian">Guardian</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-3 rounded-lg border p-4">
              <h4 className="text-sm font-semibold">Account Fields</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="bulk-enable-gender"
                      checked={enabled.gender}
                      onCheckedChange={(c) => toggleField("gender", Boolean(c))}
                      disabled={isSubmitting}
                    />
                    <Label
                      htmlFor="bulk-enable-gender"
                      className="font-medium cursor-pointer"
                    >
                      Gender
                    </Label>
                  </div>
                  <div className={cn("pl-6", !enabled.gender && "opacity-50")}>
                    <Select
                      value={gender}
                      onValueChange={(v) => setGender(v as Gender)}
                      disabled={!enabled.gender || isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select gender..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="female">Female</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="bulk-enable-role"
                      checked={enabled.role}
                      onCheckedChange={(c) => toggleField("role", Boolean(c))}
                      disabled={isSubmitting}
                    />
                    <Label
                      htmlFor="bulk-enable-role"
                      className="font-medium cursor-pointer"
                    >
                      Role
                    </Label>
                  </div>
                  <div className={cn("pl-6 space-y-1", !enabled.role && "opacity-50")}>
                    <Select
                      value={role}
                      onValueChange={(v) => setRole(v as UserRole)}
                      disabled={!enabled.role || isSubmitting}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select role..." />
                      </SelectTrigger>
                      <SelectContent>
                        {ROLES.map((r) => (
                          <SelectItem key={r.value} value={r.value}>
                            {r.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {enabled.role && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Changing roles affects user permissions and profile schema.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {isSubmitting && (
          <div className="space-y-2 pt-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Updating users...</span>
              <span>
                {progress.completed} / {progress.total} ({progressPercent}%)
              </span>
            </div>
            <Progress value={progressPercent} />
          </div>
        )}

        {result && (
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border p-3 max-h-56 overflow-y-auto">
              <div className="font-medium text-sm mb-2">
                Succeeded ({result.success.length})
              </div>
              {result.success.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Email</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.success.map((s) => (
                      <TableRow key={s.userId}>
                        <TableCell className="text-sm">{s.name}</TableCell>
                        <TableCell className="text-xs text-muted-foreground truncate max-w-[180px]">
                          {s.email}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">No users updated.</p>
              )}
            </div>

            <div className="rounded-md border p-3 max-h-56 overflow-y-auto">
              <div className="font-medium text-sm mb-2">
                Failed ({result.failed.length})
              </div>
              {result.failed.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>User</TableHead>
                      <TableHead>Error</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.failed.map((f) => (
                      <TableRow key={f.userId}>
                        <TableCell className="text-sm text-destructive">
                          {f.name}
                        </TableCell>
                        <TableCell className="text-xs text-destructive whitespace-normal break-words">
                          {f.error}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">No failures.</p>
              )}
            </div>
          </div>
        )}

        <DialogFooter>
          {result ? (
            <Button type="button" onClick={() => onOpenChange(false)}>
              Done
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting || users.length === 0 || activeFieldCount === 0}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Updating ({progress.completed}/{progress.total})
                  </>
                ) : (
                  `Apply to ${users.length} User${users.length === 1 ? "" : "s"}`
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
