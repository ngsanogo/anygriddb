/**
 * Holds the public interfaces to what 1.0 promises (ADR 0200): the REST API
 * and the administration API with their refusals, the webhooks, the MCP
 * tools, the operator commands, the environment variables, and the services
 * and volumes of the Compose files a release carries. Each is written as
 * facts, one a line, in `public-interface.freeze.txt`.
 *
 * Held elsewhere: SCIM, whose names are its standard's, by `scim/`'s tests;
 * the files of a release, by `scripts/release-archive.test.mjs`; the
 * snapshots of before, by `packages/core/src/snapshot.test.ts`.
 *
 * A fact that goes is a break: from 1.0.0 on, a major version's alone, after
 * six months of deprecation. A new one is an addition, which any version may
 * bring. After a change made on purpose, write the file again and read its
 * diff, where no line may go without that reason:
 *   FREEZE_WRITE=1 pnpm --filter @anygriddb/api exec vitest run src/public-interface.freeze.test.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  apiReadSchema,
  apiWriteSchema,
  ERRORS,
  FIELD_TYPES,
  takesApiWrites,
  WEBHOOK_EVENTS,
} from "@anygriddb/core";
import type { McpServer } from "@modelcontextprotocol/server";
import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { registerAdminApi } from "./admin-api.js";
import { USAGE } from "./cli-commands.js";
import { registerPublicApiTools } from "./mcp/tools.js";
import { signedHeaders } from "./outbound/index.js";
import { API_ERROR, buildOpenApi } from "./public-api/openapi.js";
import type { WebhookPayload } from "./webhooks.js";

const FILE = join(import.meta.dirname, "public-interface.freeze.txt");
const ROOT = join(import.meta.dirname, "../../..");

type Json = Record<string, unknown>;
type Document = {
  paths: Record<string, Record<string, Json>>;
  components: Record<string, Record<string, Json>>;
};

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** What a reference names, or the value itself. */
function follow(document: Document, value: unknown): Json {
  if (!isObject(value)) return {};
  if (typeof value.$ref !== "string") return value;
  const [kind = "", name = ""] = value.$ref.split("/").slice(2);
  return document.components[kind]?.[name] ?? {};
}

/** A schema's facts: each value it holds, by its path, with its type. */
function* schemaFacts(
  document: Document,
  schema: unknown,
  at: string,
): Generator<string> {
  const known = follow(document, schema);
  const kinds = Array.isArray(known.anyOf) ? known.anyOf : [known];
  const types = kinds.flatMap((kind: Json) => [kind.type ?? "any"].flat());
  const read = [...new Set(types.map(String))].join("|");
  const format = typeof known.format === "string" ? ` ${known.format}` : "";
  yield `${at}: ${read}${format}`;
  for (const value of Array.isArray(known.enum) ? known.enum : [])
    yield `${at} = ${String(value)}`;
  if (known.items) yield* schemaFacts(document, known.items, `${at}[]`);
  const required = (known.required ?? []) as string[];
  for (const [name, inner] of Object.entries(
    isObject(known.properties) ? known.properties : {},
  )) {
    const asked = required.includes(name) ? "" : "?";
    yield* schemaFacts(document, inner, `${at}.${name}${asked}`);
  }
}

/** A JSON body's facts, of a request or of an answer. */
function bodyFacts(document: Document, body: unknown, at: string) {
  const { content } = follow(document, body);
  const json = isObject(content) ? content["application/json"] : undefined;
  return isObject(json) ? [...schemaFacts(document, json.schema, at)] : [];
}

function documentFacts(document: Document, api: string): string[] {
  return Object.entries(document.paths).flatMap(([path, operations]) =>
    Object.entries(operations).flatMap(([method, operation]) => {
      const at = `${api} ${method.toUpperCase()} ${path}`;
      const parameters = (operation.parameters ?? []) as unknown[];
      const responses = operation.responses as Record<string, unknown>;
      return [
        ...parameters.flatMap((one) => {
          const { name, in: where, required, schema } = follow(document, one);
          const asked = required === true ? "" : "?";
          const label = `${at} ${String(where)} ${String(name)}${asked}`;
          return [...schemaFacts(document, schema, label)];
        }),
        ...bodyFacts(document, operation.requestBody, `${at} takes`),
        ...Object.entries(responses).flatMap(([status, answer]) => [
          `${at} answers ${status}`,
          // Refusals all read alike: told once, by `refusalFacts`.
          ...(status === "200"
            ? bodyFacts(document, answer, `${at} gives`)
            : []),
        ]),
      ];
    }),
  );
}

const column = {
  name: "f_title",
  label: "Title",
  fieldType: "text",
  kind: "text",
  config: {},
  description: null,
  access: "write",
  insertable: true,
  required: false,
};

/** The API's document for a base that holds one table. */
const REST = buildOpenApi(
  { id: "{base}", name: "Base" },
  [{ id: "{table}", name: "Table", columns: [column as never] }],
  "https://grid.example.org",
) as unknown as Document;

async function administrationFacts(): Promise<string[]> {
  const app = Fastify();
  const env = { PUBLIC_URL: "https://grid.example.org" };
  registerAdminApi(app, { env } as unknown as Parameters<
    typeof registerAdminApi
  >[1]);
  const answer = await app.inject("/api/v1/admin/openapi.json");
  await app.close();
  return documentFacts(answer.json<Document>(), "administration");
}

/** What every refusal holds, and the code and status of each. */
function refusalFacts(): string[] {
  return [
    ...schemaFacts(REST, API_ERROR, "refusal"),
    ...Object.entries(ERRORS).map(
      ([code, [status]]) => `refusal ${code} ${String(status)}`,
    ),
  ];
}

/** Every key a webhook may send: the compiler holds the list to the type. */
const WEBHOOK_BODY: Required<WebhookPayload> = {
  id: "",
  event: "",
  occurredAt: "",
  table: { id: "", name: "" },
  rowId: "",
  changed: [""],
  source: "",
  count: 1,
  step: { from: "", to: "", transition: "" },
  row: { id: "", status: "", fields: {} },
};

function* keysOf(value: Json, at: string): Generator<string> {
  for (const [name, inner] of Object.entries(value)) {
    yield `${at}.${name}`;
    if (isObject(inner)) yield* keysOf(inner, `${at}.${name}`);
  }
}

function webhookFacts(): string[] {
  const headers = signedHeaders({ secret: "whsec_AAAA", id: "", body: "" });
  return [
    ...WEBHOOK_EVENTS.map((event) => `webhook event ${event}`),
    ...Object.keys(headers).map((name) => `webhook header ${name}`),
    ...keysOf(WEBHOOK_BODY, "webhook body"),
  ];
}

/** How the API reads and writes the values of each type of field. */
function valueFacts(): string[] {
  return FIELD_TYPES.flatMap((fieldType) => {
    const field = { fieldType, kind: "text", external: false } as Parameters<
      typeof apiReadSchema
    >[0];
    const writes = takesApiWrites({ fieldType, relation: null });
    return [
      ...schemaFacts(REST, apiReadSchema(field), `value ${fieldType} reads`),
      ...(writes
        ? schemaFacts(REST, apiWriteSchema(field), `value ${fieldType} writes`)
        : []),
    ];
  });
}

function toolFacts(): string[] {
  const facts: string[] = [];
  const server = {
    registerTool: (name: string, tool: { inputSchema: z.ZodType }) => {
      const takes = z.toJSONSchema(tool.inputSchema, { io: "input" });
      facts.push(...schemaFacts(REST, takes, `tool ${name}`));
    },
  };
  registerPublicApiTools(
    server as unknown as McpServer,
    {} as Parameters<typeof registerPublicApiTools>[1],
    {} as Parameters<typeof registerPublicApiTools>[2],
  );
  return facts;
}

/** Each command, and each option it takes. */
function commandFacts(): string[] {
  return USAGE.split("\n")
    .filter((line) => line.startsWith("  anygriddb "))
    .flatMap((line) => {
      const name = /^ {2}(anygriddb(?: [a-z][a-z-]*)+)/.exec(line)?.[1] ?? line;
      const options = line.match(/\[?--[a-z-]+(?: <[^>]+>+)?\]?/g) ?? [];
      return [
        `command ${name}`,
        ...options.map((option) => `command ${name} ${option}`),
      ];
    });
}

/** The Compose files a release carries (`scripts/release-archive.sh`). */
const COMPOSE_FILES = [
  "compose.yml",
  "compose.managed.yml",
  "compose.ca.yml",
  "compose.proxy.yml",
  "compose.s3.yml",
  "compose.secrets.yml",
  "compose.tls.yml",
];

/** Told to the build of an image, which no operator runs. */
const OF_THE_BUILD = new Set([
  "ANYGRIDDB_VERSION",
  "ANYGRIDDB_COMMIT",
  "ANYGRIDDB_CREATED",
]);

const docker = (file: string) =>
  readFileSync(join(ROOT, "docker", file), "utf8");

/** The variables an operator sets, and the parts of the stack they run. */
function installationFacts(): string[] {
  const named = [
    ...docker(".env.example").matchAll(/^#? ?([A-Z][A-Z0-9_]+)=/gm),
    ...COMPOSE_FILES.flatMap((file) => [
      ...docker(file).matchAll(/\$\{([A-Z][A-Z0-9_]+)/g),
    ]),
  ].map(([, name = ""]) => name);
  const variables = [...new Set(named)]
    .filter((name) => !OF_THE_BUILD.has(name))
    .map((name) => `variable ${name}`);
  const parts = COMPOSE_FILES.flatMap((file) => {
    let part = "";
    return docker(file)
      .split("\n")
      .flatMap((line) => {
        part = /^([a-z]+):/.exec(line)?.[1] ?? part;
        const name = /^ {2}([a-z][a-z0-9_-]*):/.exec(line)?.[1];
        return name && ["services", "volumes"].includes(part)
          ? `${file} ${part} ${name}`
          : [];
      });
  });
  return [...variables, ...parts];
}

describe("the public interfaces", () => {
  it("keep every fact they were published with", async () => {
    const now = [
      ...documentFacts(REST, "rest"),
      ...(await administrationFacts()),
      ...valueFacts(),
      ...toolFacts(),
      ...refusalFacts(),
      ...webhookFacts(),
      ...commandFacts(),
      ...installationFacts(),
    ];
    if (process.env.FREEZE_WRITE) {
      writeFileSync(FILE, `${now.join("\n")}\n`);
      return;
    }
    const published = readFileSync(FILE, "utf8").trimEnd().split("\n");
    const gone = published.filter((fact) => !now.includes(fact));
    const added = now.filter((fact) => !published.includes(fact));
    expect(
      { gone, added },
      "a public interface changed: see the top of this file",
    ).toEqual({ gone: [], added: [] });
  });
});
