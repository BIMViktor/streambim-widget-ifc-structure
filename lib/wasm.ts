"use client";

import { resolveMvdFromViewDefinition } from "./mvd";
import type { HierarchyResult } from "./hierarchy-types";

export type { TreeNode, HierarchyResult } from "./hierarchy-types";

export type ProgressCallback = (message: string, percent: number | null) => void;

const MessageType = {
  INIT: "init",
  API_CALL: "api_call",
  READY: "ready",
  API_RESPONSE: "api_response",
  ERROR: "error",
  PROGRESS: "progress",
} as const;

const WORKER_URL = "/wasm/worker.js?v=5";

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(message)), ms)
    ),
  ]);
}

class WASMModule {
  private _messageId = 0;
  private ready: boolean | Promise<void> = false;
  private worker: Worker | null = null;
  private pending = new Map<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  onProgress: ProgressCallback | null = null;

  private generateId() {
    return `msg_${++this._messageId}_${Date.now()}`;
  }

  async init(onProgress?: ProgressCallback): Promise<void> {
    if (this.ready === true) return;
    if (this.ready instanceof Promise) return this.ready;

    if (onProgress) this.onProgress = onProgress;

    this.worker = new Worker(WORKER_URL);
    this.worker.onmessage = (e) => this.handleMessage(e.data);
    this.worker.onerror = (e) => {
      console.error("[WASM] Worker error:", e);
      this.ready = false;
      this.rejectAll(new Error(e.message || "Worker crashed"));
    };

    this.ready = withTimeout(
      new Promise<void>((resolve, reject) => {
        this.sendMessage(MessageType.INIT)
          .then(() => { this.ready = true; resolve(); })
          .catch((err) => { this.ready = false; reject(err); });
      }),
      120_000,
      "WASM init timed out after 2 minutes. Check network connection and reload."
    );

    return this.ready as Promise<void>;
  }

  private sendMessage(type: string, payload: Record<string, unknown> = {}) {
    if (!this.worker) throw new Error("Worker not initialized");
    const id = this.generateId();
    return new Promise<unknown>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type, payload, id });
    });
  }

  private handleMessage({ type, payload, id }: { type: string; payload: unknown; id: string }) {
    if (type === MessageType.PROGRESS) {
      const p = payload as { message: string; percent: number | null };
      this.onProgress?.(p.message, p.percent);
      return;
    }
    const entry = this.pending.get(id);
    if (!entry) return;
    this.pending.delete(id);
    if (type === MessageType.READY || type === MessageType.API_RESPONSE) entry.resolve(payload);
    else if (type === MessageType.ERROR) entry.reject(new Error((payload as { message: string }).message));
  }

  private rejectAll(err: Error) {
    for (const { reject } of this.pending.values()) reject(err);
    this.pending.clear();
  }

  private async call<T>(method: string, ...args: unknown[]): Promise<T> {
    if (!this.ready) await this.init();
    return withTimeout(
      this.sendMessage(MessageType.API_CALL, { method, args }) as Promise<T>,
      300_000,
      "IFC parsing timed out after 5 minutes. Try a smaller file first (e.g. SE-TRV_BRIDGE)."
    );
  }

  async extractHierarchy(data: ArrayBuffer, onProgress?: ProgressCallback): Promise<HierarchyResult> {
    if (onProgress) this.onProgress = onProgress;
    const result = await this.call<HierarchyResult>("extractHierarchy", data);
    return {
      ...result,
      mvd: result.mvd ?? resolveMvdFromViewDefinition(result.viewDefinition, result.schema),
    };
  }
}

const wasm = new WASMModule();
export default wasm;
