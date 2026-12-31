import Fastify from "fastify";
import multipart from "@fastify/multipart";
import fastifyStatic from "@fastify/static";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSliceJob, getJob, listJobs } from "./slicer.js";

const PORT = Number(process.env.PORT ?? 8080);
const DATA_DIR = process.env.DATA_DIR ?? "/data";
const WEB_ROOT = process.env.WEB_ROOT ?? "/opt/web";

const app = Fastify({ logger: true });

await app.register(multipart, { limits: { fileSize: 300 * 1024 * 1024 } });
await app.register(fastifyStatic, { root: WEB_ROOT, wildcard: false });

app.get("/api/health", () => ({ ok: true }));
app.get("/api/jobs", () => listJobs());
app.get("/api/jobs/:id", (req, reply) => {
  const job = getJob((req.params as { id: string }).id);
  if (!job) return reply.code(404).send({ error: "unknown job" });
  return job;
});

app.get("/api/jobs/:id/gcode", async (req, reply) => {
  const { id } = req.params as { id: string };
  const job = getJob(id);
  if (!job) return reply.code(404).send({ error: "unknown job" });
  const plate = Number((req.query as { plate?: string }).plate ?? 1);
  const file = `plate_${plate}.gcode`;
  if (!job.outputs.includes(file)) return reply.code(404).send({ error: "file not ready" });
  const { readFile } = await import("node:fs/promises");
  const buf = await readFile(path.join(job.outdir, file));
  void reply.header("content-type", "text/plain");
  const base = job.inputName.replace(/\.[^.]+$/, "");
  void reply.header("content-disposition", `attachment; filename="${base}-plate${plate}.gcode"`);
  return reply.send(buf);
});

app.post("/api/slice", async (req, reply) => {
  const part = await req.file();
  if (!part) return reply.code(400).send({ error: "missing file" });
  const fields = part.fields as Record<string, { value?: string }>;
  const printer = fields.printer?.value ?? "Bambu Lab P1S";
  const filament = fields.filament?.value ?? "Bambu PLA Basic";
  const id = Date.now().toString(36);
  const inbox = path.join(DATA_DIR, "inbox");
  await mkdir(inbox, { recursive: true });
  const inputPath = path.join(inbox, `${id}-${part.filename}`);
  await writeFile(inputPath, await part.toBuffer());
  const job = await createSliceJob(inputPath, part.filename, printer, filament);
  return reply.code(201).send({ id: job.id });
});

// SPA fallback
app.setNotFoundHandler((req, reply) => {
  if (req.raw.url?.startsWith("/api/")) return reply.code(404).send({ error: "not found" });
  return reply.sendFile("index.html");
});

await app.listen({ port: PORT, host: "0.0.0.0" });