import { AwsClient } from "aws4fetch";
import type {
  MailMessage,
  MailPort,
} from "../../domain/usecase/adapter-interface/paidSaasPorts.js";

export type SesMailEnv = {
  SES_REGION?: string;
  SES_ACCESS_KEY_ID?: string;
  SES_SECRET_ACCESS_KEY?: string;
  MAIL_FROM_ADDRESS?: string;
  SES_ENDPOINT_URL?: string;
};

export type SesMailConfig = {
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  fromAddress: string;
  endpointUrl: string | null;
};

const required = (value: string | undefined, name: string): string => {
  if (value === undefined || value.trim() === "")
    throw new Error(`${name} is missing (PAID_SAAS_ENABLED is true)`);
  return value;
};

export const sesMailConfigFromEnv = (env: SesMailEnv): SesMailConfig => ({
  region: required(env.SES_REGION, "SES_REGION"),
  accessKeyId: required(env.SES_ACCESS_KEY_ID, "SES_ACCESS_KEY_ID"),
  secretAccessKey: required(env.SES_SECRET_ACCESS_KEY, "SES_SECRET_ACCESS_KEY"),
  fromAddress: required(env.MAIL_FROM_ADDRESS, "MAIL_FROM_ADDRESS"),
  endpointUrl:
    env.SES_ENDPOINT_URL === undefined || env.SES_ENDPOINT_URL.trim() === ""
      ? null
      : env.SES_ENDPOINT_URL,
});

export class SesMailAdapter implements MailPort {
  private readonly client: AwsClient;
  private readonly endpoint: string;

  constructor(private readonly config: SesMailConfig) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: "ses",
      region: config.region,
    });
    this.endpoint =
      config.endpointUrl ?? `https://email.${config.region}.amazonaws.com`;
  }

  async send(message: MailMessage): Promise<void> {
    const response = await this.client.fetch(
      `${this.endpoint}/v2/email/outbound-emails`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          FromEmailAddress: this.config.fromAddress,
          Destination: { ToAddresses: [message.to] },
          Content: {
            Simple: {
              Subject: { Data: message.subject, Charset: "UTF-8" },
              Body: { Text: { Data: message.text, Charset: "UTF-8" } },
            },
          },
        }),
      },
    );
    if (!response.ok)
      throw new Error(`SES SendEmail failed with HTTP ${response.status}`);
  }
}
