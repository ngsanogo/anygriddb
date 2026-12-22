import type { Need } from "../../lib/form-needs";

/**
 * What the form of a source needs before it is tested or saved, in the
 * order its fields are drawn. A password saved before stands while it
 * still goes where it went (`passwordKept`); the replica's is asked only
 * when its own address changed (`replicaPasswordAsked`).
 */
export function sourceNeeds(input: {
  name: string;
  database: string;
  host: string;
  username: string;
  password: string;
  passwordKept: boolean;
  replicaPassword: string;
  replicaPasswordAsked: boolean;
  say: {
    name: string;
    database: string;
    host: string;
    username: string;
    password: string;
    replicaPassword: string;
  };
}): Need[] {
  return [
    {
      missing: !input.name.trim(),
      say: input.say.name,
      field: "source-name",
    },
    {
      missing: !input.database.trim(),
      say: input.say.database,
      field: "source-database",
    },
    {
      missing: !input.host.trim(),
      say: input.say.host,
      field: "source-host",
    },
    {
      missing: !input.username.trim(),
      say: input.say.username,
      field: "source-username",
    },
    {
      missing: !input.password && !input.passwordKept,
      say: input.say.password,
      field: "source-password",
    },
    {
      missing: !input.replicaPassword && input.replicaPasswordAsked,
      say: input.say.replicaPassword,
      field: "source-replica-password",
    },
  ];
}
