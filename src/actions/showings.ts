"use server";

type ShowingResult = {
  success: boolean;
  requiresLogin?: boolean;
  message: string;
};

type ShowingInput = {
  listingId: string;
  sparkId?: string;
  source?: string;
  requestedAt: string;
  notes?: string;
};

export async function requestShowing(
  input: ShowingInput
): Promise<ShowingResult> {
  void input;

  return {
    success: false,
    message: "Please contact your agent to schedule a showing.",
  };
}

export async function cancelShowing(
  requestId: string
): Promise<ShowingResult> {
  void requestId;

  return {
    success: false,
    message: "Please contact your agent to change your appointment.",
  };
}