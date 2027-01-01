import type {
  MailMessage,
  MailPort,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export class InMemoryMailSender implements MailPort {
  readonly sent: MailMessage[] = [];

  async send(message: MailMessage): Promise<void> {
    this.sent.push(message);
  }
}
