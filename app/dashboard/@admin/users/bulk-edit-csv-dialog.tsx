"use client";

import { useEffect, useMemo, useState } from "react";
import Papa from "papaparse";
import { format, isValid, parse, parseISO } from "date-fns";
import { Batch } from "@/lib/api/batch";
import {
  buildMergedUpdatePayload,
  getUserById,
  listUsers,
  updateUsersBulk,
  UpdateUsersBulkResponse,
} from "@/lib/api/user";
import { useDepartments } from "@/lib/departments";
import {
  BulkUpdateUserItem,
  BulkUpdateUserPatch,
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
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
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
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from "lucide-react";

type TabValue = "student" | "parent" | "staff";

const STAFF_ROLES: UserRole[] = ["teacher", "admin", "hod", "principal", "staff"];

const EXPORT_HEADERS = [
  "User ID",
  "Email",
  "First Name",
  "Last Name",
  "Role",
  "Phone",
  "Gender",
  "Batch",
  "Batch Name",
  "Adm Number",
  "Adm Year",
  "Candidate Code",
  "Department",
  "Date of Birth",
  "Designation",
  "Date of Joining",
  "Relation",
  "Child Candidate Code",
] as const;

const HEADER_ALIASES: Record<string, string> = {
  "user id": "user_id",
  userid: "user_id",
  user_id: "user_id",
  _id: "user_id",
  id: "user_id",
  email: "email",
  "first name": "first_name",
  first_name: "first_name",
  firstname: "first_name",
  "last name": "last_name",
  last_name: "last_name",
  lastname: "last_name",
  role: "role",
  phone: "phone",
  gender: "gender",
  batch: "batch",
  "batch id": "batch",
  batch_id: "batch",
  "batch name": "batch_name",
  batch_name: "batch_name",
  "adm number": "adm_number",
  adm_number: "adm_number",
  "adm year": "adm_year",
  adm_year: "adm_year",
  "candidate code": "candidate_code",
  candidate_code: "candidate_code",
  department: "department",
  "date of birth": "date_of_birth",
  date_of_birth: "date_of_birth",
  designation: "designation",
  "date of joining": "date_of_joining",
  date_of_joining: "date_of_joining",
  relation: "relation",
  "child candidate code": "child_candidate_code",
  child_candidate_code: "child_candidate_code",
};

const VALID_ROLES = new Set<UserRole>([
  "student",
  "teacher",
  "parent",
  "principal",
  "hod",
  "staff",
  "admin",
]);

const VALID_GENDERS = new Set<Gender>(["male", "female", "other"]);
const VALID_RELATIONS = new Set<ParentRelation>(["mother", "father", "guardian"]);

type CsvRow = Record<string, string | undefined>;

interface FieldChange {
  field: string;
  from: string;
  to: string;
}

interface ParsedEditRow {
  rowNumber: number;
  userId?: string;
  email?: string;
  name: string;
  changes: FieldChange[];
  errors: string[];
  updateItem?: BulkUpdateUserItem;
}

interface BulkEditCsvDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedUsers: User[];
  visibleUsers: User[];
  batches: Batch[];
  activeTab: TabValue;
  activeSearch: string;
  selectedBatchId?: string;
  onSuccess?: () => void;
}

function toIsoDate(value: string): string | undefined {
  const v = value.trim();
  if (!v) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) {
    const d = parseISO(v);
    return isValid(d) ? format(d, "yyyy-MM-dd") : undefined;
  }
  for (const fmt of ["d/M/yyyy", "dd/MM/yyyy", "M/d/yyyy", "MM/dd/yyyy"]) {
    const d = parse(v, fmt, new Date());
    if (isValid(d)) return format(d, "yyyy-MM-dd");
  }
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return undefined;
  return format(d, "yyyy-MM-dd");
}

function formatDateOnly(value?: string): string {
  if (!value) return "";
  return toIsoDate(value) ?? "";
}

function getBatchDisplayName(batch: unknown, batches: Batch[]): string {
  if (!batch) return "";
  if (typeof batch === "string") {
    return batches.find((b) => b._id === batch)?.name ?? "";
  }
  if (typeof batch === "object" && "name" in batch) {
    return String((batch as { name?: string }).name ?? "");
  }
  return "";
}

function getBatchIdString(batch: unknown): string {
  if (!batch) return "";
  if (typeof batch === "string") return batch;
  if (typeof batch === "object" && "_id" in batch) {
    return String((batch as { _id?: string })._id ?? "");
  }
  return "";
}

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function usersToCsv(users: User[], batches: Batch[]): string {
  const rows = users.map((user) => {
    const p = (user.profile ?? {}) as Record<string, unknown>;
    const batchId = getBatchIdString(p.batch);
    const batchName = getBatchDisplayName(p.batch, batches);
    const childObj = p.child as { profile?: { candidate_code?: string } } | undefined;

    return [
      user._id,
      user.email,
      user.first_name ?? "",
      user.last_name ?? "",
      user.role,
      user.phone !== undefined && user.phone !== null ? String(user.phone) : "",
      user.gender ?? "",
      batchId,
      batchName,
      String(p.adm_number ?? ""),
      p.adm_year !== undefined && p.adm_year !== null ? String(p.adm_year) : "",
      String(p.candidate_code ?? ""),
      String(p.department ?? ""),
      formatDateOnly(p.date_of_birth as string | undefined),
      String(p.designation ?? ""),
      formatDateOnly(p.date_of_joining as string | undefined),
      String(p.relation ?? ""),
      String(childObj?.profile?.candidate_code ?? p.child_candidate_code ?? ""),
    ];
  });

  return Papa.unparse({ fields: [...EXPORT_HEADERS], data: rows }) + "\n";
}

export function BulkEditCsvDialog({
  open,
  onOpenChange,
  selectedUsers,
  visibleUsers,
  batches,
  activeTab,
  activeSearch,
  selectedBatchId,
  onSuccess,
}: BulkEditCsvDialogProps) {
  const configuredDepts = useDepartments();
  const validDeptSet = useMemo(() => {
    if (configuredDepts.length === 0) return null;
    return new Set(configuredDepts.map((d) => d.code.toUpperCase()));
  }, [configuredDepts]);

  const [file, setFile] = useState<File | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [parsedRows, setParsedRows] = useState<ParsedEditRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<UpdateUsersBulkResponse["data"] | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  const resetState = () => {
    setFile(null);
    setIsExporting(false);
    setIsParsing(false);
    setIsSubmitting(false);
    setProgress({ completed: 0, total: 0 });
    setParsedRows(null);
    setError(null);
    setResult(null);
    setResultMessage(null);
  };

  useEffect(() => {
    if (!open) resetState();
  }, [open]);

  const batchLookup = useMemo(() => {
    const byId = new Map<string, Batch>();
    const byNameOrCode = new Map<string, Batch>();
    for (const b of batches) {
      byId.set(b._id, b);
      if (b.id) byNameOrCode.set(b.id.trim().toLowerCase(), b);
      if (b.name) byNameOrCode.set(b.name.trim().toLowerCase(), b);
    }
    return { byId, byNameOrCode };
  }, [batches]);

  const resolveBatch = (raw: string): Batch | undefined => {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    return batchLookup.byId.get(trimmed) ?? batchLookup.byNameOrCode.get(trimmed.toLowerCase());
  };

  const fetchUsersForRole = async (
    role: UserRole,
    extra?: { batch?: string }
  ): Promise<User[]> => {
    const collected: User[] = [];
    let page = 1;
    const MAX_PAGES = 50;

    while (page <= MAX_PAGES) {
      const res = await listUsers({
        role,
        page,
        limit: 100,
        search: activeSearch || undefined,
        batch: extra?.batch,
        full: true,
      });
      collected.push(...res.users);
      if (!res.pagination?.hasNextPage || res.users.length === 0) break;
      page += 1;
    }

    return collected;
  };

  const fetchAllFilteredUsers = async (): Promise<User[]> => {
    if (activeTab === "staff") {
      const all: User[] = [];
      for (const role of STAFF_ROLES) {
        try {
          const users = await fetchUsersForRole(role);
          all.push(...users);
        } catch (err) {
          console.error(`Failed to fetch ${role} users for CSV`, err);
        }
      }
      return all;
    }

    return fetchUsersForRole(activeTab, {
      batch: activeTab === "student" ? selectedBatchId : undefined,
    });
  };

  const fetchFullUsersByIds = async (ids: string[]): Promise<User[]> => {
    const loaded: User[] = [];
    for (let i = 0; i < ids.length; i += 5) {
      const chunk = ids.slice(i, i + 5);
      const batch = await Promise.all(
        chunk.map(async (id) => {
          try {
            return await getUserById(id);
          } catch {
            return null;
          }
        })
      );
      for (const u of batch) {
        if (u) loaded.push(u);
      }
    }
    return loaded;
  };

  const handleExport = async (mode: "selected" | "page" | "all") => {
    try {
      setError(null);
      setIsExporting(true);

      let usersToExport: User[] = [];
      if (mode === "selected") {
        usersToExport = await fetchFullUsersByIds(selectedUsers.map((u) => u._id));
      } else if (mode === "page") {
        usersToExport = await fetchFullUsersByIds(visibleUsers.map((u) => u._id));
      } else {
        usersToExport = await fetchAllFilteredUsers();
      }

      if (usersToExport.length === 0) {
        setError("No users available to export.");
        return;
      }

      const csv = usersToCsv(usersToExport, batches);
      const stamp = format(new Date(), "yyyyMMdd-HHmm");
      downloadCsvFile(`ams-users-${activeTab}-${mode}-${stamp}.csv`, csv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to export CSV");
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChange = async (nextFile: File | null) => {
    setFile(nextFile);
    setParsedRows(null);
    setResult(null);
    setResultMessage(null);
    setError(null);

    if (!nextFile) return;

    try {
      setIsParsing(true);

      const rawRows = await new Promise<CsvRow[]>((resolve, reject) => {
        Papa.parse<CsvRow>(nextFile, {
          header: true,
          skipEmptyLines: true,
          transformHeader: (h) => {
            const norm = h.trim().toLowerCase().replace(/\s+/g, " ");
            return HEADER_ALIASES[norm] ?? norm;
          },
          complete: (res) => {
            if (res.errors?.length) {
              reject(new Error(res.errors[0]?.message || "Failed to parse CSV"));
              return;
            }
            resolve(res.data || []);
          },
        });
      });

      if (!rawRows.length) {
        setParsedRows([]);
        setError("CSV file is empty.");
        return;
      }

      // Build user lookup map using full user records (`full: true`)
      const userById = new Map<string, User>();
      const userByEmail = new Map<string, User>();
      const registerUser = (u: User) => {
        userById.set(u._id, u);
        if (u.email) userByEmail.set(u.email.toLowerCase(), u);
      };

      const filteredUsers = await fetchAllFilteredUsers().catch(() => []);
      for (const u of filteredUsers) registerUser(u);

      const missingIds = Array.from(
        new Set(
          rawRows
            .map((r) => (r.user_id || "").trim())
            .filter((id) => id && !userById.has(id))
        )
      );

      if (missingIds.length > 0) {
        const fetchedMissing = await fetchFullUsersByIds(missingIds);
        for (const u of fetchedMissing) registerUser(u);
      }

      const preview: ParsedEditRow[] = rawRows.map((r, idx) => {
        const rowNumber = idx + 2;
        const userIdRaw = (r.user_id || "").trim();
        const emailRaw = (r.email || "").trim().toLowerCase();
        const rowErrors: string[] = [];

        const matchedUser =
          (userIdRaw ? userById.get(userIdRaw) : undefined) ??
          (emailRaw ? userByEmail.get(emailRaw) : undefined);

        if (!matchedUser) {
          rowErrors.push("User not found (provide a valid User ID or Email)");
          return {
            rowNumber,
            userId: userIdRaw || undefined,
            email: emailRaw || undefined,
            name: `${(r.first_name || "").trim()} ${(r.last_name || "").trim()}`.trim() || "Unknown",
            changes: [],
            errors: rowErrors,
          };
        }

        const existingP = (matchedUser.profile ?? {}) as Record<string, unknown>;
        const patch: BulkUpdateUserPatch = {};
        const profilePatch: NonNullable<BulkUpdateUserPatch["profile"]> = {};
        const changes: FieldChange[] = [];

        const checkStr = (
          csvVal: string | undefined,
          currentVal: string | undefined,
          label: string,
          apply: (v: string) => void
        ) => {
          if (csvVal === undefined) return;
          const next = csvVal.trim();
          const prev = (currentVal ?? "").trim();
          if (next && next !== prev) {
            apply(next);
            changes.push({ field: label, from: prev || "—", to: next });
          }
        };

        checkStr(r.first_name, matchedUser.first_name, "First Name", (v) => {
          patch.first_name = v;
        });
        checkStr(r.last_name, matchedUser.last_name, "Last Name", (v) => {
          patch.last_name = v;
        });

        if (r.phone !== undefined && r.phone.trim() !== "") {
          const digits = r.phone.replace(/\D/g, "");
          const parsedPhone = Number(digits);
          if (!digits || Number.isNaN(parsedPhone)) {
            rowErrors.push("Invalid phone number");
          } else if (parsedPhone !== matchedUser.phone) {
            patch.phone = parsedPhone;
            changes.push({
              field: "Phone",
              from: matchedUser.phone ? String(matchedUser.phone) : "—",
              to: String(parsedPhone),
            });
          }
        }

        if (r.gender !== undefined && r.gender.trim() !== "") {
          const g = r.gender.trim().toLowerCase() as Gender;
          if (!VALID_GENDERS.has(g)) {
            rowErrors.push("Gender must be male, female, or other");
          } else if (g !== matchedUser.gender) {
            patch.gender = g;
            changes.push({
              field: "Gender",
              from: matchedUser.gender || "—",
              to: g,
            });
          }
        }

        let targetRole: UserRole = matchedUser.role;
        if (r.role !== undefined && r.role.trim() !== "") {
          const nextRole = r.role.trim().toLowerCase() as UserRole;
          if (!VALID_ROLES.has(nextRole)) {
            rowErrors.push(`Invalid role "${r.role}"`);
          } else {
            targetRole = nextRole;
            if (nextRole !== matchedUser.role) {
              patch.role = nextRole;
              changes.push({ field: "Role", from: matchedUser.role, to: nextRole });
            }
          }
        }

        const validateDepartment = (rawDept: string) => {
          const dept = rawDept.trim().toUpperCase();
          if (validDeptSet && !validDeptSet.has(dept)) {
            rowErrors.push(
              `Department "${dept}" is not in configured departments (${Array.from(validDeptSet).join(", ")})`
            );
            return null;
          }
          return dept;
        };

        if (targetRole === "student") {
          const currentBatchId = getBatchIdString(existingP.batch);
          const currentBatchCode =
            typeof existingP.batch === "object" && existingP.batch !== null && "id" in existingP.batch
              ? String((existingP.batch as { id?: string }).id ?? "")
              : batches.find((b) => b._id === currentBatchId)?.id ?? "";
          const currentBatchLabel = getBatchDisplayName(existingP.batch, batches) || currentBatchId;

          const rawBatch = (r.batch || "").trim();
          const rawBatchName = (r.batch_name || "").trim();
          const isUnchangedBatch = (val: string) =>
            val === currentBatchId ||
            (currentBatchCode !== "" && val.toLowerCase() === currentBatchCode.toLowerCase()) ||
            val.toLowerCase() === currentBatchLabel.toLowerCase();

          const batchInput =
            rawBatch && !isUnchangedBatch(rawBatch)
              ? rawBatch
              : rawBatchName && !isUnchangedBatch(rawBatchName)
                ? rawBatchName
                : "";

          if (batchInput) {
            const resolved = resolveBatch(batchInput);
            if (!resolved) {
              rowErrors.push(`Unknown batch "${batchInput}"`);
            } else if (resolved._id !== currentBatchId) {
              profilePatch.batch = resolved._id;
              changes.push({
                field: "Batch",
                from: currentBatchLabel || "—",
                to: resolved.name,
              });
            }
          }

          checkStr(r.adm_number, existingP.adm_number as string | undefined, "Adm Number", (v) => {
            profilePatch.adm_number = v;
          });
          checkStr(
            r.candidate_code,
            existingP.candidate_code as string | undefined,
            "Candidate Code",
            (v) => {
              profilePatch.candidate_code = v;
            }
          );

          if (r.adm_year !== undefined && r.adm_year.trim() !== "") {
            const parsedYear = Number.parseInt(r.adm_year.trim(), 10);
            if (Number.isNaN(parsedYear)) {
              rowErrors.push("Adm Year must be a number");
            } else if (parsedYear !== existingP.adm_year) {
              profilePatch.adm_year = parsedYear;
              changes.push({
                field: "Adm Year",
                from: existingP.adm_year ? String(existingP.adm_year) : "—",
                to: String(parsedYear),
              });
            }
          }

          if (r.department !== undefined && r.department.trim() !== "") {
            const dept = validateDepartment(r.department);
            if (dept && dept !== existingP.department) {
              profilePatch.department = dept;
              changes.push({
                field: "Department",
                from: String(existingP.department || "—"),
                to: dept,
              });
            }
          }

          if (r.date_of_birth !== undefined && r.date_of_birth.trim() !== "") {
            const dob = toIsoDate(r.date_of_birth);
            const prevDob = formatDateOnly(existingP.date_of_birth as string | undefined);
            if (!dob) {
              rowErrors.push("Invalid Date of Birth");
            } else if (dob !== prevDob) {
              profilePatch.date_of_birth = dob;
              changes.push({ field: "Date of Birth", from: prevDob || "—", to: dob });
            }
          }
        } else if (STAFF_ROLES.includes(targetRole)) {
          checkStr(
            r.designation,
            existingP.designation as string | undefined,
            "Designation",
            (v) => {
              profilePatch.designation = v;
            }
          );

          if (r.department !== undefined && r.department.trim() !== "") {
            const dept = validateDepartment(r.department);
            if (dept && dept !== existingP.department) {
              profilePatch.department = dept;
              changes.push({
                field: "Department",
                from: String(existingP.department || "—"),
                to: dept,
              });
            }
          }

          if (r.date_of_joining !== undefined && r.date_of_joining.trim() !== "") {
            const doj = toIsoDate(r.date_of_joining);
            const prevDoj = formatDateOnly(existingP.date_of_joining as string | undefined);
            if (!doj) {
              rowErrors.push("Invalid Date of Joining");
            } else if (doj !== prevDoj) {
              profilePatch.date_of_joining = doj;
              changes.push({ field: "Date of Joining", from: prevDoj || "—", to: doj });
            }
          }
        } else if (targetRole === "parent") {
          if (r.relation !== undefined && r.relation.trim() !== "") {
            const rel = r.relation.trim().toLowerCase() as ParentRelation;
            if (!VALID_RELATIONS.has(rel)) {
              rowErrors.push("Relation must be mother, father, or guardian");
            } else if (rel !== existingP.relation) {
              profilePatch.relation = rel;
              changes.push({
                field: "Relation",
                from: String(existingP.relation || "—"),
                to: rel,
              });
            }
          }

          const existingChildCode =
            (existingP.child as { profile?: { candidate_code?: string } } | undefined)?.profile
              ?.candidate_code ?? (existingP.child_candidate_code as string | undefined);
          checkStr(r.child_candidate_code, existingChildCode, "Child Candidate Code", (v) => {
            profilePatch.child_candidate_code = v;
          });
        }

        if (Object.keys(profilePatch).length > 0) {
          patch.profile = profilePatch;
        }

        const updateItem: BulkUpdateUserItem | undefined =
          rowErrors.length === 0 && changes.length > 0
            ? {
                id: matchedUser._id,
                email: matchedUser.email,
                name: matchedUser.name,
                data: buildMergedUpdatePayload(matchedUser, patch),
              }
            : undefined;

        return {
          rowNumber,
          userId: matchedUser._id,
          email: matchedUser.email,
          name: matchedUser.name,
          changes,
          errors: rowErrors,
          updateItem,
        };
      });

      setParsedRows(preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse CSV");
    } finally {
      setIsParsing(false);
    }
  };

  const rowsWithErrors = useMemo(
    () => parsedRows?.filter((r) => r.errors.length > 0) ?? [],
    [parsedRows]
  );
  const rowsWithChanges = useMemo(
    () => parsedRows?.filter((r) => r.errors.length === 0 && r.changes.length > 0) ?? [],
    [parsedRows]
  );
  const unchangedCount = useMemo(
    () => parsedRows?.filter((r) => r.errors.length === 0 && r.changes.length === 0).length ?? 0,
    [parsedRows]
  );

  const handleSubmit = async () => {
    if (!parsedRows) {
      setError("Upload an edited CSV file first.");
      return;
    }
    if (rowsWithErrors.length > 0) {
      setError(`Fix ${rowsWithErrors.length} row error(s) before applying updates.`);
      return;
    }
    const items = rowsWithChanges
      .map((r) => r.updateItem)
      .filter((item): item is BulkUpdateUserItem => Boolean(item));

    if (items.length === 0) {
      setError("No changes detected in the uploaded CSV.");
      return;
    }

    try {
      setError(null);
      setResult(null);
      setResultMessage(null);
      setIsSubmitting(true);
      setProgress({ completed: 0, total: items.length });

      const response = await updateUsersBulk(items, {
        concurrency: 5,
        onProgress: (completed, total) => setProgress({ completed, total }),
      });

      setResult(response.data);
      setResultMessage(response.message);

      if (response.data.success.length > 0 && onSuccess) {
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk CSV update failed");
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
        if (!isSubmitting && !isExporting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Bulk Edit Users via CSV
          </DialogTitle>
          <DialogDescription>
            Export users with full IDs and batch details, edit any columns in a spreadsheet (including moving students by Batch ID, Batch Code, or Batch Name), and upload to preview and apply changes.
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
                Completed: {succeededCount} updated, {failedCount} failed.
              </div>
            </AlertDescription>
          </Alert>
        )}

        {/* Step 1: Export */}
        <div className="rounded-lg border p-4 space-y-3">
          <div>
            <h4 className="text-sm font-semibold">1. Export Editable CSV</h4>
            <p className="text-xs text-muted-foreground">
              Keep <span className="font-mono">User ID</span> or{" "}
              <span className="font-mono">Email</span> intact so uploaded rows match existing users.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedUsers.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleExport("selected")}
                disabled={isExporting || isSubmitting}
              >
                <Download className="mr-2 h-4 w-4" />
                Export Selected ({selectedUsers.length})
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleExport("page")}
              disabled={isExporting || isSubmitting || visibleUsers.length === 0}
            >
              <Download className="mr-2 h-4 w-4" />
              Export Current Page ({visibleUsers.length})
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleExport("all")}
              disabled={isExporting || isSubmitting}
            >
              {isExporting ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Download className="mr-2 h-4 w-4" />
              )}
              Export All in Filter
            </Button>
          </div>
        </div>

        {/* Step 2: Upload Edited CSV */}
        <div className="rounded-lg border p-4 space-y-3">
          <div>
            <Label htmlFor="bulk-edit-csv-file" className="text-sm font-semibold">
              2. Upload Edited CSV
            </Label>
            <p className="text-xs text-muted-foreground">
              Only rows with modified values will be sent to the server.
            </p>
          </div>
          <Input
            id="bulk-edit-csv-file"
            type="file"
            accept=".csv,text/csv"
            disabled={isSubmitting || isParsing}
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
          {file && (
            <p className="text-xs text-muted-foreground">Selected file: {file.name}</p>
          )}

          {isParsing && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Comparing CSV against existing users...
            </div>
          )}
        </div>

        {/* Step 3: Diff Preview */}
        {parsedRows && !result && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold">3. Change Preview</span>
              <div className="flex flex-wrap gap-2 text-xs">
                <Badge variant="secondary">{rowsWithChanges.length} to update</Badge>
                <Badge variant="outline">{unchangedCount} unchanged</Badge>
                {rowsWithErrors.length > 0 && (
                  <Badge variant="destructive">{rowsWithErrors.length} with errors</Badge>
                )}
              </div>
            </div>

            <div className="rounded-md border max-h-64 overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">Row</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Detected Changes / Errors</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsedRows
                    .filter((r) => r.errors.length > 0 || r.changes.length > 0)
                    .slice(0, 100)
                    .map((r) => (
                      <TableRow key={r.rowNumber}>
                        <TableCell className="text-muted-foreground">{r.rowNumber}</TableCell>
                        <TableCell>
                          <div className="font-medium text-sm">{r.name}</div>
                          <div className="text-xs text-muted-foreground">{r.email || r.userId || "—"}</div>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          {r.errors.length > 0 ? (
                            <div className="text-xs text-destructive space-y-0.5">
                              {r.errors.map((errMsg, i) => (
                                <div key={i}>{errMsg}</div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {r.changes.map((c, i) => (
                                <Badge key={i} variant="outline" className="text-xs font-normal">
                                  <span className="font-medium mr-1">{c.field}:</span>
                                  <span className="line-through text-muted-foreground mr-1">
                                    {c.from}
                                  </span>
                                  → {c.to}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  {rowsWithChanges.length === 0 && rowsWithErrors.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={3} className="text-center text-sm text-muted-foreground py-6">
                        All rows match existing user records. No changes to apply.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            {rowsWithChanges.length + rowsWithErrors.length > 100 && (
              <p className="text-xs text-muted-foreground">
                Showing first 100 of {rowsWithChanges.length + rowsWithErrors.length} rows with changes or errors.
              </p>
            )}
          </div>
        )}

        {isSubmitting && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Applying CSV updates...</span>
              <span>
                {progress.completed} / {progress.total} ({progressPercent}%)
              </span>
            </div>
            <Progress value={progressPercent} />
          </div>
        )}

        {result && result.failed.length > 0 && (
          <div className="rounded-md border p-3 max-h-48 overflow-y-auto space-y-1.5">
            <div className="text-sm font-medium text-destructive">Failed Updates</div>
            {result.failed.map((f) => (
              <div key={f.userId} className="text-xs text-destructive">
                <span className="font-medium">{f.name}</span> ({f.email}): {f.error}
              </div>
            ))}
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
                disabled={
                  isSubmitting ||
                  isParsing ||
                  rowsWithErrors.length > 0 ||
                  rowsWithChanges.length === 0
                }
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Updating ({progress.completed}/{progress.total})
                  </>
                ) : (
                  <>
                    <Upload className="mr-2 h-4 w-4" />
                    Apply {rowsWithChanges.length} Update{rowsWithChanges.length === 1 ? "" : "s"}
                  </>
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
