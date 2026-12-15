import "server-only";

const labels: Record<string, string> = {
  message: "You have a new message",
  showing: "You have a showing update",
  document: "You have a document update",
  journey: "You have a journey update",
  assignment: "You have an assignment update",
  task: "You have a task update",
  reminder: "You have an upcoming reminder",
  property: "You have a property update",
};

export function buildNotificationEmail(
  role: "client" | "agent",
  category: string
) {
  const subject =
    labels[category] ?? "You have a new portal notification";

  const portal =
    role === "agent"
      ? "https://www.sandstone.homes/agent-portal/notifications"
      : "https://www.sandstone.homes/portal/notifications";

  return {
    subject: `Sandstone | ${subject}`,
    body: [
      "Sandstone Real Estate Group",
      "",
      subject + ".",
      "",
      "Sign in to your secure Sandstone portal to view the details.",
      "",
      portal,
      "",
      "This is an automated account notification.",
      "Please do not reply directly to this email.",
      "",
      "Sandstone Real Estate Group",
      "https://www.sandstone.homes",
    ].join("\n"),
  };
}