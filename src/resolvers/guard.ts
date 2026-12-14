export const NOT_ADMIN = 'Only Jira admins can manage Is It Us?.';

type Result = { ok: false; error: string };

/** Runs the handler only when the admin check passes; a failed or erroring check denies. */
export function adminOnly<Req, Res>(
  isAdmin: () => Promise<boolean>,
  onError: (e: unknown) => Result,
  handler: (req: Req) => Promise<Res> | Res,
): (req: Req) => Promise<Res | Result> {
  return async (req) => {
    try {
      if (!(await isAdmin())) return { ok: false, error: NOT_ADMIN };
    } catch (e) {
      return onError(e);
    }
    return handler(req);
  };
}

export interface PermissionsResponse {
  ok: boolean;
  json(): Promise<unknown>;
}

export async function hasAdminister(res: PermissionsResponse): Promise<boolean> {
  if (!res.ok) return false;
  const body = (await res.json()) as { permissions?: { ADMINISTER?: { havePermission?: unknown } } } | null;
  return body?.permissions?.ADMINISTER?.havePermission === true;
}
