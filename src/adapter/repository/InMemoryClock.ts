import type { Clock } from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class InMemoryClock implements Clock {
  constructor(private current: Date) {}

  now(): Date {
    return new Date(this.current.getTime());
  }

  set(date: Date): void {
    this.current = new Date(date.getTime());
  }
}
