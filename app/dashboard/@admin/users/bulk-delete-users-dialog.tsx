"use client";

import { useEffect, useState } from "react";
import { deleteUsersBulk, DeleteUsersBulkResponse } from "@/lib/api/user";
import { User } from "@/lib/types/UserTypes";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertCircle, CheckCircle2, Loader2, Trash2 } from "lucide-react";

interface BulkDeleteUsersDialogProps {
  users: User[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (deletedUserIds: string[]) => void;
}

export function BulkDeleteUsersDialog({
  users,
  open,
  onOpenChange,
  onSuccess,
}: BulkDeleteUsersDialogProps) {
  const [confirmText, setConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [progress, setProgress] = useState<{ completed: number; total: number }>({
    completed: 0,
    total: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DeleteUsersBulkResponse["data"] | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setConfirmText("");
      setIsDeleting(false);
      setProgress({ completed: 0, total: 0 });
      setError(null);
      setResult(null);
      setResultMessage(null);
    }
  }, [open]);

  const handleConfirm = async () => {
    if (users.length === 0) return;

    try {
      setError(null);
      setResult(null);
      setResultMessage(null);
      setIsDeleting(true);
      setProgress({ completed: 0, total: users.length });

      const response = await deleteUsersBulk(users, {
        concurrency: 5,
        onProgress: (completed, total) => setProgress({ completed, total }),
      });

      setResult(response.data);
      setResultMessage(response.message);

      const deletedIds = response.data.success.map((s) => s.userId);
      if (deletedIds.length > 0 && onSuccess) {
        onSuccess(deletedIds);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Bulk delete failed");
    } finally {
      setIsDeleting(false);
    }
  };

  const progressPercent =
    progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  const isConfirmed = confirmText.trim().toUpperCase() === "DELETE";
  const succeededCount = result?.success.length ?? 0;
  const failedCount = result?.failed.length ?? 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isDeleting) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-lg w-full max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" />
            {result
              ? "Bulk Delete Summary"
              : `Delete ${users.length} Selected User${users.length === 1 ? "" : "s"}?`}
          </DialogTitle>
          <DialogDescription>
            {result
              ? "Review the deletion results below."
              : "This action cannot be undone. Authentication credentials, profiles, and role-specific records for these users will be permanently deleted."}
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
                Completed: {succeededCount} deleted, {failedCount} failed.
              </div>
            </AlertDescription>
          </Alert>
        )}

        {!result && (
          <div className="space-y-4">
            <div className="rounded-md border max-h-44 overflow-y-auto p-3 space-y-2 bg-muted/20">
              {users.map((u) => (
                <div
                  key={u._id}
                  className="flex items-center justify-between gap-2 text-sm"
                >
                  <div className="min-w-0">
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className="text-xs text-muted-foreground">({u.email})</span>
                  </div>
                  <Badge variant="outline" className="capitalize shrink-0">
                    {u.role}
                  </Badge>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <Label htmlFor="bulk-delete-confirm">
                Type <span className="font-mono font-semibold">DELETE</span> to confirm
              </Label>
              <Input
                id="bulk-delete-confirm"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="DELETE"
                disabled={isDeleting}
                autoComplete="off"
              />
            </div>
          </div>
        )}

        {isDeleting && (
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Deleting users...</span>
              <span>
                {progress.completed} / {progress.total} ({progressPercent}%)
              </span>
            </div>
            <Progress value={progressPercent} />
          </div>
        )}

        {result && result.failed.length > 0 && (
          <div className="rounded-md border p-3 max-h-44 overflow-y-auto space-y-1.5">
            <div className="text-sm font-medium text-destructive">Failed Deletions</div>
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
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={handleConfirm}
                disabled={isDeleting || !isConfirmed || users.length === 0}
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Deleting ({progress.completed}/{progress.total})
                  </>
                ) : (
                  `Delete ${users.length} User${users.length === 1 ? "" : "s"}`
                )}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
