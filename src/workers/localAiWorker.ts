import { pipeline, env } from "@huggingface/transformers";

env.allowLocalModels = false;
env.useBrowserCache = true;

type TextGenPipeline = (
  messages: Array<{ role: string; content: string }>,
  options?: { max_new_tokens?: number; do_sample?: boolean; temperature?: number },
) => Promise<Array<{ generated_text?: Array<{ role?: string; content?: string }> | string }>>;

type AsrPipeline = (
  audio: Float32Array,
  options?: { language?: string; task?: string },
) => Promise<{ text?: string }>;

const LIGHT_TEXT_MODEL_ID = "HuggingFaceTB/SmolLM2-135M-Instruct";
const LIGHT_STT_MODEL_ID = "onnx-community/whisper-tiny";

let textPipe: TextGenPipeline | null = null;
let sttPipe: AsrPipeline | null = null;

async function detectDevice(): Promise<"webgpu" | "wasm"> {
  try {
    const nav = self.navigator as Navigator & { gpu?: { requestAdapter?: () => Promise<unknown> } };
    if (nav?.gpu?.requestAdapter) {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) return "webgpu";
    }
  } catch {
    // Fallback to wasm
  }
  return "wasm";
}

function postProgress(modelKey: "text" | "stt", progress: number, detail: string) {
  self.postMessage({
    type: "progress",
    modelKey,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    detail,
  });
}

self.onmessage = async (event: MessageEvent) => {
  const { id, action, payload } = event.data as {
    id: string;
    action: "load-text" | "load-stt" | "generate-text" | "transcribe" | "unload-all";
    payload?: Record<string, unknown>;
  };

  try {
    if (action === "load-text") {
      if (!textPipe) {
        const device = await detectDevice();
        postProgress("text", 5, `SmolLM2-135M hazırlanıyor (${device.toUpperCase()})...`);
        const loaded = await (pipeline as unknown as (
          task: string,
          model: string,
          opts: Record<string, unknown>,
        ) => Promise<unknown>)("text-generation", LIGHT_TEXT_MODEL_ID, {
          device,
          dtype: "q4",
          progress_callback: (info: { progress?: number; status?: string; file?: string }) => {
            if (typeof info?.progress === "number") {
              const fileLabel = info.file ? ` (${info.file.split("/").pop()})` : "";
              postProgress("text", info.progress, `SmolLM2-135M${fileLabel} indiriliyor...`);
            }
          },
        });
        textPipe = loaded as TextGenPipeline;
      }
      self.postMessage({ id, ok: true, result: { ready: true, model: LIGHT_TEXT_MODEL_ID } });
      return;
    }

    if (action === "load-stt") {
      if (!sttPipe) {
        const device = await detectDevice();
        postProgress("stt", 5, `Whisper-tiny hazırlanıyor (${device.toUpperCase()})...`);
        const loaded = await (pipeline as unknown as (
          task: string,
          model: string,
          opts: Record<string, unknown>,
        ) => Promise<unknown>)("automatic-speech-recognition", LIGHT_STT_MODEL_ID, {
          device,
          dtype: "q4",
          progress_callback: (info: { progress?: number; file?: string }) => {
            if (typeof info?.progress === "number") {
              const fileLabel = info.file ? ` (${info.file.split("/").pop()})` : "";
              postProgress("stt", info.progress, `Whisper-tiny${fileLabel} indiriliyor...`);
            }
          },
        });
        sttPipe = loaded as AsrPipeline;
      }
      self.postMessage({ id, ok: true, result: { ready: true, model: LIGHT_STT_MODEL_ID } });
      return;
    }

    if (action === "generate-text") {
      if (!textPipe) {
        throw new Error("Yerel metin modeli henüz yüklenmedi.");
      }
      const userMessage = String(payload?.message ?? "");
      const contextSummary = String(payload?.contextSummary ?? "");
      const output = await textPipe(
        [
          {
            role: "system",
            content: `Sen İvme uygulamasının kısa ve pratik Türkçe kişisel gelişim koçusun. Günlük özet: ${contextSummary}`,
          },
          { role: "user", content: userMessage },
        ],
        {
          max_new_tokens: 160,
          do_sample: true,
          temperature: 0.6,
        },
      );
      const generated = output?.[0]?.generated_text;
      let reply = "";
      if (Array.isArray(generated)) {
        const last = generated[generated.length - 1];
        reply = typeof last?.content === "string" ? last.content.trim() : "";
      } else if (typeof generated === "string") {
        reply = generated.trim();
      }
      self.postMessage({ id, ok: true, result: { reply: reply || "Şu an yerel modelden yanıt alınamadı." } });
      return;
    }

    if (action === "transcribe") {
      if (!sttPipe) {
        throw new Error("Yerel ses modeli henüz yüklenmedi.");
      }
      const audioData = payload?.audio as Float32Array;
      const result = await sttPipe(audioData, {
        language: "turkish",
        task: "transcribe",
      });
      self.postMessage({ id, ok: true, result: { text: (result?.text ?? "").trim() } });
      return;
    }

    if (action === "unload-all") {
      textPipe = null;
      sttPipe = null;
      if (typeof caches !== "undefined") {
        const keys = await caches.keys().catch(() => []);
        await Promise.all(
          keys
            .filter((k) => k.toLowerCase().includes("transformers"))
            .map((k) => caches.delete(k).catch(() => false)),
        );
      }
      self.postMessage({ id, ok: true, result: { cleared: true } });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Yerel model hatası";
    self.postMessage({ id, ok: false, error: message });
  }
};
