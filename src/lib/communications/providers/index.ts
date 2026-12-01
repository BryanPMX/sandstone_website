import "server-only";

import { ResendProvider } from "./resend";
import { TwilioProvider } from "./twilio";

import type {
  CommunicationProvider,
  DeliveryProvider,
} from "../types";

export function getDeliveryProvider(
  provider: CommunicationProvider
): DeliveryProvider | null {
  switch (provider) {
    case "resend":
      return new ResendProvider();

    case "twilio":
      return new TwilioProvider();

    default:
      return null;
  }
}