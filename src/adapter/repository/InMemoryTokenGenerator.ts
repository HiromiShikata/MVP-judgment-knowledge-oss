import type { TokenGenerator } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class InMemoryTokenGenerator implements TokenGenerator {
  private issued = 0;

  constructor(private readonly queued: string[] = []) {}

  generate(): string {
    const next = this.queued.shift();
    if (next !== undefined) return next;
    this.issued += 1;
    return `in-memory-token-${this.issued}`;
  }
}
