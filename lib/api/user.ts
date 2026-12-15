/**
 * User API Service
 * Handles all user-related API operations for admin management
 */

import { getTeacherStudents } from "../dummy-data";
import {
  ListUsersParams,
  ListUsersResponse,
  ApiResponse,
  User,
  UpdateUserData,
  BulkCreateUserData,
  BulkCreateUsersResponseData,
  BulkUpdateUserPatch,
  BulkUpdateUserItem,
  BulkUpdateUsersSuccess,
  BulkUpdateUsersFailure,
  BulkUpdateUsersResponseData,
  BulkDeleteUsersSuccess,
  BulkDeleteUsersFailure,
  BulkDeleteUsersResponseData,
  BatchRef,
  Department,
  ParentRelation,
} from "../types/UserTypes";

const API_BASE = process.env.NEXT_PUBLIC_API_URL;

/**
 * List users with pagination, filtering, and search (admin only)
 * @param params - Query parameters for filtering and pagination
 */
export async function listUsers(params: ListUsersParams): Promise<ListUsersResponse> {
  const queryParams = new URLSearchParams();
  queryParams.append('role', params.role);
  if (params.page) queryParams.append('page', params.page.toString());
  if (params.limit) queryParams.append('limit', params.limit.toString());
  if (params.search) queryParams.append('search', params.search);
  if (params.batch) queryParams.append('batch', params.batch);
  if (params.full) queryParams.append('full', 'true');
  if ((params as any).sort) queryParams.append('sort', (params as any).sort);
  if ((params as any).order) queryParams.append('order', (params as any).order);

    const response = await fetch(`${API_BASE}/user/list?${queryParams.toString()}`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
      },
      credentials: 'include',
    });

    if (!response.ok) {
      let message = 'Failed to fetch users';
      try {
        const error = await response.json();
        message = error.message || message;
      } catch {
        // Keep default message when error body is not JSON
      }
      throw new Error(message);
    }

    const result: ApiResponse<ListUsersResponse> = await response.json();
    return result.data;
}

/**
 * Fetch a specific user by ID
 */
export async function getUserById(id: string): Promise<User> {
  const response = await fetch(`${API_BASE}/user/${id}`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
  });

  const result: ApiResponse<User> = await response.json();

  if (!response.ok) {
    // Sometimes the backend returns 422 but includes the user data anyway
    if (response.status === 422 && result.data) {
      return result.data;
    }
    throw new Error(result.message || 'Failed to fetch user');
  }

  return result.data;
}

/**
 * Update a user by ID (admin only)
 */
export async function updateUserById(id: string, data: UpdateUserData): Promise<any> {
  const response = await fetch(`${API_BASE}/user/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify(data),
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.message || 'Failed to update user');
  }
  return result;
}

/**
 * Delete a user by ID (admin only)
 */
export async function deleteUserById(id: string): Promise<void> {
  const response = await fetch(`${API_BASE}/user/${id}`, {
    method: 'DELETE',
    credentials: 'include',
  });

  if (!response.ok) {
    let message = 'Failed to delete user';
    try {
      const error = await response.json();
      message = error.message || message;
    } catch {
      // Keep default message when error body is not JSON
    }
    throw new Error(message);
  }
}

/**
 * Create multiple users in bulk (admin only)
 */
export type CreateUsersBulkResponse = ApiResponse<BulkCreateUsersResponseData> & {
  httpStatus: number;
};

export async function createUsersBulk(users: BulkCreateUserData[]): Promise<CreateUsersBulkResponse> {
  const response = await fetch(`${API_BASE}/user/bulk`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: JSON.stringify({ users }),
  });

  const result = (await response.json()) as ApiResponse<BulkCreateUsersResponseData>;
  // Backend may return 422 for "completed with failures" while still providing structured results.
  if (!response.ok && response.status !== 422) {
    throw new Error(result.message || 'Failed to create users');
  }
  return { ...result, httpStatus: response.status };
}

const STAFF_ROLES = new Set(["teacher", "hod", "principal", "staff", "admin"]);

function extractBatchId(batch: BatchRef | string | undefined): string | undefined {
  if (!batch) return undefined;
  return typeof batch === "string" ? batch : batch._id;
}

function toIsoDateOnly(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value.trim())) return value.trim();
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return parsed.toISOString().split("T")[0];
}

function nonNull<T>(value: T | null | undefined): T | undefined {
  return value === null || value === undefined ? undefined : value;
}

function nonEmptyStr(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed === "" ? undefined : value;
}

/**
 * Merge a partial bulk-edit patch into a user's existing fields & profile so
 * `PUT /user/:id` does not drop untouched profile fields.
 */
export function buildMergedUpdatePayload(user: User, patch: BulkUpdateUserPatch): UpdateUserData {
  const effectiveRole = patch.role ?? user.role;
  const updateData: UpdateUserData = {};

  const firstName = nonEmptyStr(patch.first_name) ?? nonEmptyStr(user.first_name);
  const lastName = nonEmptyStr(patch.last_name) ?? nonEmptyStr(user.last_name);
  const phone = nonNull(patch.phone) ?? nonNull(user.phone);
  const gender = nonNull(patch.gender) ?? nonNull(user.gender);

  if (firstName !== undefined) updateData.first_name = firstName;
  if (lastName !== undefined) updateData.last_name = lastName;
  if (phone !== undefined && !Number.isNaN(phone)) updateData.phone = phone;
  if (gender !== undefined) updateData.gender = gender;
  if (patch.role !== undefined) updateData.role = patch.role;

  const existing = (user.profile ?? {}) as Record<string, unknown>;
  const patchProfile = patch.profile ?? {};
  const mergedProfile: NonNullable<UpdateUserData["profile"]> = {};

  if (effectiveRole === "student") {
    const admNumber = nonEmptyStr(patchProfile.adm_number) ?? nonEmptyStr(existing.adm_number);
    const admYear = nonNull(patchProfile.adm_year) ?? nonNull(existing.adm_year as number | null | undefined);
    const candidateCode = nonEmptyStr(patchProfile.candidate_code) ?? nonEmptyStr(existing.candidate_code);
    const department = (nonEmptyStr(patchProfile.department) ?? nonEmptyStr(existing.department)) as Department | undefined;
    const dob = nonEmptyStr(patchProfile.date_of_birth) ?? toIsoDateOnly(existing.date_of_birth);
    const batch = extractBatchId(
      nonNull(patchProfile.batch) ?? nonNull(existing.batch as BatchRef | string | null | undefined)
    );

    if (admNumber !== undefined) mergedProfile.adm_number = admNumber;
    if (admYear !== undefined && !Number.isNaN(admYear)) mergedProfile.adm_year = admYear;
    if (candidateCode !== undefined) mergedProfile.candidate_code = candidateCode;
    if (department !== undefined) mergedProfile.department = department;
    if (dob !== undefined) mergedProfile.date_of_birth = dob;
    if (batch !== undefined && batch !== "") mergedProfile.batch = batch;
  } else if (STAFF_ROLES.has(effectiveRole)) {
    const designation = nonEmptyStr(patchProfile.designation) ?? nonEmptyStr(existing.designation);
    const department = (nonEmptyStr(patchProfile.department) ?? nonEmptyStr(existing.department)) as Department | undefined;
    const dateOfJoining = nonEmptyStr(patchProfile.date_of_joining) ?? toIsoDateOnly(existing.date_of_joining);

    if (designation !== undefined) mergedProfile.designation = designation;
    if (department !== undefined) mergedProfile.department = department;
    if (dateOfJoining !== undefined) mergedProfile.date_of_joining = dateOfJoining;
  } else if (effectiveRole === "parent") {
    const relation = (nonNull(patchProfile.relation) ?? nonNull(existing.relation)) as ParentRelation | undefined;
    const existingChild = existing.child as { profile?: { candidate_code?: string } } | undefined;
    const childCandidateCode =
      nonEmptyStr(patchProfile.child_candidate_code) ??
      nonEmptyStr(existingChild?.profile?.candidate_code) ??
      nonEmptyStr(existing.child_candidate_code);

    if (relation !== undefined) mergedProfile.relation = relation;
    if (childCandidateCode !== undefined) mergedProfile.child_candidate_code = childCandidateCode;
  }

  if (Object.keys(mergedProfile).length > 0) {
    updateData.profile = mergedProfile;
  }

  return updateData;
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
  onProgress?: (completed: number, total: number) => void
): Promise<void> {
  const total = items.length;
  if (total === 0) return;

  let index = 0;
  let completed = 0;
  const workerCount = Math.min(concurrency, total);

  const runners = Array.from({ length: workerCount }, async () => {
    while (index < total) {
      const current = items[index++];
      await worker(current);
      completed += 1;
      onProgress?.(completed, total);
    }
  });

  await Promise.all(runners);
}

export type UpdateUsersBulkResponse = ApiResponse<BulkUpdateUsersResponseData> & {
  httpStatus: number;
};

/**
 * Update multiple users in bulk using bounded-concurrency `PUT /user/:id` calls (admin only).
 */
export async function updateUsersBulk(
  items: BulkUpdateUserItem[],
  options?: { concurrency?: number; onProgress?: (completed: number, total: number) => void }
): Promise<UpdateUsersBulkResponse> {
  const success: BulkUpdateUsersSuccess[] = [];
  const failed: BulkUpdateUsersFailure[] = [];

  await runWithConcurrency(
    items,
    options?.concurrency ?? 5,
    async (item) => {
      try {
        await updateUserById(item.id, item.data);
        success.push({ userId: item.id, email: item.email, name: item.name });
      } catch (err) {
        failed.push({
          userId: item.id,
          email: item.email,
          name: item.name,
          error: err instanceof Error ? err.message : 'Failed to update user',
        });
      }
    },
    options?.onProgress
  );

  const httpStatus = failed.length > 0 ? (success.length > 0 ? 207 : 422) : 200;

  return {
    status_code: httpStatus,
    message:
      failed.length > 0
        ? `Updated ${success.length} user(s) with ${failed.length} failure(s)`
        : `Successfully updated ${success.length} user(s)`,
    data: { success, failed },
    httpStatus,
  };
}

/**
 * Fetch each user's full record (`getUserById`) before merging and calling `PUT /user/:id`,
 * ensuring lean list-row payloads never cause untouched profile fields to be dropped.
 */
export async function updateUsersWithPatchBulk(
  users: Array<Pick<User, "_id" | "email" | "name" | "role">>,
  buildPatch: (fullUser: User) => BulkUpdateUserPatch | null,
  options?: { concurrency?: number; onProgress?: (completed: number, total: number) => void }
): Promise<UpdateUsersBulkResponse> {
  const success: BulkUpdateUsersSuccess[] = [];
  const failed: BulkUpdateUsersFailure[] = [];

  await runWithConcurrency(
    users,
    options?.concurrency ?? 5,
    async (user) => {
      try {
        const fullUser = await getUserById(user._id);
        const patch = buildPatch(fullUser);
        if (!patch) return;
        const payload = buildMergedUpdatePayload(fullUser, patch);
        await updateUserById(user._id, payload);
        success.push({ userId: user._id, email: user.email, name: user.name });
      } catch (err) {
        failed.push({
          userId: user._id,
          email: user.email,
          name: user.name,
          error: err instanceof Error ? err.message : 'Failed to update user',
        });
      }
    },
    options?.onProgress
  );

  const httpStatus = failed.length > 0 ? (success.length > 0 ? 207 : 422) : 200;

  return {
    status_code: httpStatus,
    message:
      failed.length > 0
        ? `Updated ${success.length} user(s) with ${failed.length} failure(s)`
        : `Successfully updated ${success.length} user(s)`,
    data: { success, failed },
    httpStatus,
  };
}

export type DeleteUsersBulkResponse = ApiResponse<BulkDeleteUsersResponseData> & {
  httpStatus: number;
};

/**
 * Delete multiple users in bulk using bounded-concurrency `DELETE /user/:id` calls (admin only).
 */
export async function deleteUsersBulk(
  users: Array<Pick<User, "_id" | "email" | "name">>,
  options?: { concurrency?: number; onProgress?: (completed: number, total: number) => void }
): Promise<DeleteUsersBulkResponse> {
  const success: BulkDeleteUsersSuccess[] = [];
  const failed: BulkDeleteUsersFailure[] = [];

  await runWithConcurrency(
    users,
    options?.concurrency ?? 5,
    async (user) => {
      try {
        await deleteUserById(user._id);
        success.push({ userId: user._id, email: user.email, name: user.name });
      } catch (err) {
        failed.push({
          userId: user._id,
          email: user.email,
          name: user.name,
          error: err instanceof Error ? err.message : 'Failed to delete user',
        });
      }
    },
    options?.onProgress
  );

  const httpStatus = failed.length > 0 ? (success.length > 0 ? 207 : 422) : 200;

  return {
    status_code: httpStatus,
    message:
      failed.length > 0
        ? `Deleted ${success.length} user(s) with ${failed.length} failure(s)`
        : `Successfully deleted ${success.length} user(s)`,
    data: { success, failed },
    httpStatus,
  };
}

export type { User };
