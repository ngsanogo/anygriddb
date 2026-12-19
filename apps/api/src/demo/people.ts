/** Who signs in to a demo, and what each of them is there to show. */
export const DEMO_PEOPLE = {
  owner: { email: "demo@example.org", displayName: "Demo" },
  reader: { email: "reader@example.org", displayName: "Reader" },
  editor: { email: "editor@example.org", displayName: "Editor" },
  commenter: { email: "commenter@example.org", displayName: "Commenter" },
  contributor: { email: "contributor@example.org", displayName: "Contributor" },
  approver: { email: "approver@example.org", displayName: "Approver" },
  validator: { email: "validator@example.org", displayName: "Validator" },
} as const;
