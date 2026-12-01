export interface ApiErrorShape {
  message: string;
  status?: number;
  code?: string | null;
  /** Short code people can report, e.g. "error.code.invalid · HTTP 401" (sign-in errors). */
  reference?: string | null;
}

export class ApiError extends Error {
  status: number;
  code: string | null;
  reference: string | null;
  constructor(e: ApiErrorShape) {
    super(e.message);
    this.status = e.status ?? 0;
    this.code = e.code ?? null;
    this.reference = e.reference ?? null;
  }
}
