import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { LineDecoder } from "./decoder";
import { AnalyzeRequest, Response } from "./protocol";

export interface EngineOptions {
  binaryPath: string;
  cwd: string;
  log: (line: string) => void;
  onExit?: (code: number | null) => void;
  /** Soft memory limit for the Go runtime, in MiB. */
  memoryLimitMb?: number;
}

interface Pending {
  resolve: (response: Response) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

const REQUEST_TIMEOUT_MS = 130_000;

/** EngineClient owns one `nilawayd serve` process and its request/response ids. */
export class EngineClient {
  private child?: ChildProcessWithoutNullStreams;
  private readonly decoder = new LineDecoder();
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private stopping = false;

  constructor(private readonly options: EngineOptions) {}

  get running(): boolean {
    return this.child !== undefined && this.child.exitCode === null;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.stopping = false;
    const env = { ...process.env };
    if (this.options.memoryLimitMb) {
      env.GOMEMLIMIT = `${this.options.memoryLimitMb}MiB`;
    }
    const child = spawn(this.options.binaryPath, ["serve"], {
      cwd: this.options.cwd,
      env,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    this.child = child;

    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => this.onData(chunk));

    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      for (const line of chunk.split(/\r?\n/)) {
        if (line.trim().length > 0) {
          this.options.log(line);
        }
      }
    });

    child.on("error", (error: Error) => {
      this.failAll(error);
    });

    child.on("exit", (code: number | null) => {
      this.child = undefined;
      this.failAll(new Error(`nilawayd exited with code ${code}`));
      if (!this.stopping) {
        this.options.onExit?.(code);
      }
    });
  }

  stop(): void {
    this.stopping = true;
    this.failAll(new Error("nilawayd stopped"));
    this.child?.kill();
    this.child = undefined;
  }

  async version(): Promise<Response> {
    return this.send("version", {});
  }

  async analyze(request: AnalyzeRequest): Promise<Response> {
    return this.send("analyze", request);
  }

  private send(op: string, body: object): Promise<Response> {
    this.start();
    const child = this.child;
    if (!child) {
      return Promise.reject(new Error("nilawayd is not running"));
    }
    const id = this.nextId++;
    const line = JSON.stringify({ id, op, ...body }) + "\n";
    return new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`nilawayd did not answer within ${REQUEST_TIMEOUT_MS} ms`));
      }, REQUEST_TIMEOUT_MS);
      this.pending.set(id, { resolve, reject, timer });
      child.stdin.write(line, (error) => {
        if (error) {
          this.pending.delete(id);
          clearTimeout(timer);
          reject(error);
        }
      });
    });
  }

  private onData(chunk: string): void {
    for (const line of this.decoder.push(chunk)) {
      let response: Response;
      try {
        response = JSON.parse(line) as Response;
      } catch {
        this.options.log(`unparsable engine output: ${line}`);
        continue;
      }
      const waiting = this.pending.get(response.id);
      if (!waiting) {
        continue;
      }
      this.pending.delete(response.id);
      clearTimeout(waiting.timer);
      waiting.resolve(response);
    }
  }

  private failAll(error: Error): void {
    for (const [, waiting] of this.pending) {
      clearTimeout(waiting.timer);
      waiting.reject(error);
    }
    this.pending.clear();
  }
}
