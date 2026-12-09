/** An error whose message is safe and useful to show to the person. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function bad(message: string, extra?: Record<string, unknown>): ApiError {
  return new ApiError(400, message, extra);
}
