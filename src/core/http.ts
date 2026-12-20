export type SuccessBody<T> = { data: T };

export type FailureBody = {
  error: {
    code: string;
    message: string;
  };
};

export function ok<T>(data: T, status = 200): Response {
  return Response.json({ data } satisfies SuccessBody<T>, { status });
}
