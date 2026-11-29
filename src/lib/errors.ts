export interface ApiErrorShape {
  message: string;
  status?: number;
  code?: string | null;
}

export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(e: ApiErrorShape) {
    super(e.message);
    this.status = e.status ?? 0;
    this.code = e.code ?? null;
  }
}
