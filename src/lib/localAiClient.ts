import { LocalModelRuntimeState } from "@/types";

type WorkerPending = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
};

type ProgressListener = (modelKey: "text" | "stt", state: LocalModelRuntimeState) => void;

class LocalAiManager {
  private worker: Worker | null = null;
  private pending = new Map<string, WorkerPending>();
  private listeners = new Set<ProgressListener>();

  private ensureWorker(): Worker {
    if (!this.worker) {
      this.worker = new Worker(new URL("../workers/localAiWorker.ts", import.meta.url), {
        type: "module",
      });
      this.worker.onmessage = (event: MessageEvent) => {
        const msg = event.data as {
          type?: string;
          modelKey?: "text" | "stt";
          progress?: number;
          detail?: string;
          id?: string;
          ok?: boolean;
          result?: unknown;
          error?: string;
        };

        if (msg.type === "progress" && msg.modelKey) {
          const state: LocalModelRuntimeState = {
            status: "downloading",
            progress: msg.progress ?? 0,
            detail: msg.detail,
          };
          this.listeners.forEach((fn) => fn(msg.modelKey!, state));
          return;
        }

        if (msg.id) {
          const entry = this.pending.get(msg.id);
          if (!entry) return;
          this.pending.delete(msg.id);
          if (msg.ok) {
            entry.resolve(msg.result);
          } else {
            entry.reject(new Error(msg.error || "Yerel model işlemi başarısız"));
          }
        }
      };
    }
    return this.worker;
  }

  subscribeProgress(listener: ProgressListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private callWorker<T>(action: string, payload?: Record<string, unknown>): Promise<T> {
    const worker = this.ensureWorker();
    const id = `w_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      worker.postMessage({ id, action, payload });
    });
  }

  async loadTextModel(): Promise<void> {
    this.listeners.forEach((fn) =>
      fn("text", { status: "downloading", progress: 2, detail: "SmolLM2-135M başlatılıyor..." }),
    );
    try {
      await this.callWorker("load-text");
      this.listeners.forEach((fn) =>
        fn("text", { status: "ready", progress: 100, detail: "SmolLM2-135M hazır" }),
      );
    } catch (err) {
      this.listeners.forEach((fn) =>
        fn("text", {
          status: "error",
          progress: 0,
          detail: err instanceof Error ? err.message : "İndirme başarısız",
        }),
      );
      throw err;
    }
  }

  async loadSttModel(): Promise<void> {
    this.listeners.forEach((fn) =>
      fn("stt", { status: "downloading", progress: 2, detail: "Whisper-tiny başlatılıyor..." }),
    );
    try {
      await this.callWorker("load-stt");
      this.listeners.forEach((fn) =>
        fn("stt", { status: "ready", progress: 100, detail: "Whisper-tiny hazır" }),
      );
    } catch (err) {
      this.listeners.forEach((fn) =>
        fn("stt", {
          status: "error",
          progress: 0,
          detail: err instanceof Error ? err.message : "İndirme başarısız",
        }),
      );
      throw err;
    }
  }

  async generateReply(message: string, contextSummary: string): Promise<string> {
    const res = await this.callWorker<{ reply: string }>("generate-text", {
      message,
      contextSummary,
    });
    return res.reply;
  }

  async transcribePcm16k(audio: Float32Array): Promise<string> {
    const res = await this.callWorker<{ text: string }>("transcribe", { audio });
    return res.text;
  }

  async unloadAndClearCache(): Promise<void> {
    if (this.worker) {
      await this.callWorker("unload-all").catch(() => undefined);
      this.worker.terminate();
      this.worker = null;
    }
    this.listeners.forEach((fn) => {
      fn("text", { status: "idle", progress: 0 });
      fn("stt", { status: "idle", progress: 0 });
    });
  }
}

export const localAiManager = new LocalAiManager();

/**
 * Resample an arbitrary recorded audio Blob to 16kHz mono Float32Array in memory.
 */
export async function decodeAudioBlobTo16kPcm(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    const targetRate = 16000;
    const frameCount = Math.max(1, Math.round(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, frameCount, targetRate);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start(0);
    const rendered = await offline.startRendering();
    return new Float32Array(rendered.getChannelData(0));
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
