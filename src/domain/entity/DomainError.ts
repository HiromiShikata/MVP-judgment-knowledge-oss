export class DomainError extends Error {
  constructor(
    message: string,
    readonly status:
      | "unauthorized"
      | "forbidden"
      | "notFound"
      | "conflict"
      | "badRequest"
      | "tooManyRequests"
      | "unavailable",
  ) {
    super(message);
    this.name = "DomainError";
  }
}
export class UnauthorizedError extends DomainError {
  constructor() {
    super("Unauthorized", "unauthorized");
  }
}
export class ForbiddenError extends DomainError {
  constructor() {
    super("Forbidden", "forbidden");
  }
}
export class NotFoundError extends DomainError {
  constructor() {
    super("Not found", "notFound");
  }
}
export class ConflictError extends DomainError {
  constructor() {
    super("Conflict", "conflict");
  }
}
export class TermsVersionChangedError extends DomainError {
  constructor() {
    super("TermsVersionChanged", "conflict");
  }
}
export class BadRequestError extends DomainError {
  constructor() {
    super("Bad Request", "badRequest");
  }
}
export class PasswordLoginRequiredError extends DomainError {
  constructor() {
    super(
      "このサーバーは Google でのログインを使えないため、パスワードを外せません。",
      "badRequest",
    );
  }
}
export class UnavailableError extends DomainError {
  constructor() {
    super("Service Unavailable", "unavailable");
  }
}
export class TooManyAttemptsError extends DomainError {
  constructor() {
    super("Too many attempts", "tooManyRequests");
  }
}
