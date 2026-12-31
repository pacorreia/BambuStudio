import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";

export interface SliceJob {
  id: string;
  state: "queued" | "running" | "done" | "error";
  progress: number;
  printer: string;
  filament: string;
  inputPath: string;
  inputName: string;
  outdir: string;
  outputs: string[];
  log: string;
  error?: string;
  created: number;
}

const SLICER_BIN = process.env.SLICER_BIN ?? "/BambuStudio/build/package/bin/bambu-studio";
const DATA_DIR = process.env.DATA_DIR ?? "/data";

const jobs = new Map<string, SliceJob>();
const queue: string[] = [];
let running = false;

export function listJobs(): SliceJob[] {
  return [...jobs.values()].sort((a, b) => b.created - a.created).map(publicJob);
}

export function getJob(id: string): SliceJob | undefined {
  const j = jobs.get(id);
  return j ? publicJob(j) : undefined;
}

function publicJob(j: SliceJob) {
  const { log, ...rest } = j;
  return { ...rest, log: log.length > 4000 ? log.slice(-4000) : log };
}

export async function createSliceJob(
  inputPath: string,
  inputName: string,
  printer: string,
  filament: string,
): Promise<SliceJob> {
  const id = randomUUID();
  const outdir = path.join(DATA_DIR, "jobs", id);
  await mkdir(outdir, { recursive: true });
  const job: SliceJob = {
    id,
    state: "queued",
    progress: 0,
    printer,
    filament,
    inputPath,
    inputName,
    outdir,
    outputs: [],
    log: "",
    created: Date.now(),
  };
  jobs.set(id, job);
  queue.push(id);
  void runNext();
  return job;
}

// Flags verified against `bambu-studio --help` (02.09.02.62) and against the
// headless crash behavior of the binary: --slice 0 slices all plates and
// writes plate_N.gcode into --outputdir, exiting 0. The --export-3mf /
// --export-png paths go through the GL thumbnail renderer, which segfaults
// headless (glfw Wayland/X init), so they are deliberately omitted; the
// gcode is the print artifact the web UI downloads.
function sliceArgs(job: SliceJob): string[] {
  return ["--slice", "0", "--outputdir", job.outdir, job.inputPath];
}

async function runNext(): Promise<void> {
  if (running) return;
  const id = queue.shift();
  if (!id) return;
  const job = jobs.get(id);
  if (!job) return runNext();
  running = true;
  job.state = "running";

  const child = spawn(SLICER_BIN, sliceArgs(job), {
    env: { ...process.env, HOME: job.outdir },
  });

  const feed = (chunk: Buffer) => {
    const text = chunk.toString();
    job.log += text;
    const m = text.match(/(\d{1,3})%/);
    if (m) job.progress = Math.min(100, Number(m[1]));
  };
  child.stdout.on("data", feed);
  child.stderr.on("data", feed);

  child.on("close", async (code) => {
    running = false;
    if (code === 0) {
      job.state = "done";
      job.progress = 100;
      const { readdir } = await import("node:fs/promises");
      job.outputs = (await readdir(job.outdir))
        .filter((f) => /^plate_\d+\.gcode$/.test(f))
        .sort();
    } else {
      job.state = "error";
      job.error = `slicer exited with code ${code}`;
    }
    void runNext();
  });
}