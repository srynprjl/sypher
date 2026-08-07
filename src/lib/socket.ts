import { useEffect, useState } from "react";
import { getGuestId } from "./api";

type Handler = (data: any) => void;
export type SocketStatus = "idle" | "connecting" | "open" | "reconnecting";

class ChatSocket {
  private ws: WebSocket | null = null;
  private handlers = new Map<string, Set<Handler>>();
  private queue: string[] = [];
  private retries = 0;
  private status: SocketStatus = "idle";
  private statusListeners = new Set<(s: SocketStatus) => void>();
  private url: string;

  constructor() {
    // Separate hosting: VITE_WS_URL wins, then VITE_API_URL (http→ws), then same origin.
    const api = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
    const wsBase =
      (import.meta.env.VITE_WS_URL || "").replace(/\/+$/, "") || (api ? api.replace(/^http/, "ws") : "");
    // The browser can't set headers on a WebSocket, so we pass the guest id as
    // a query param — the server accepts the cookie OR this ?gid= fallback.
    const gid = encodeURIComponent(getGuestId());
    this.url = wsBase
      ? `${wsBase}/ws?gid=${gid}`
      : `${window.location.protocol === "https:" ? "wss:" : "ws:"}//${window.location.host}/ws?gid=${gid}`;
  }

  private setStatus(s: SocketStatus) {
    if (this.status === s) return;
    this.status = s;
    for (const fn of this.statusListeners) fn(s);
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.setStatus(this.retries === 0 ? "connecting" : "reconnecting");
    try {
      const ws = new WebSocket(this.url);
      this.ws = ws;

      ws.onopen = () => {
        this.retries = 0;
        this.setStatus("open");
        for (const m of this.queue.splice(0)) ws.send(m);
      };

      ws.onmessage = (ev) => {
        let data: any;
        try {
          data = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (data && typeof data.type === "string") this.dispatch(data.type, data);
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        this.setStatus("reconnecting");
        const delay = Math.min(1000 * 2 ** this.retries, 15000);
        this.retries += 1;
        setTimeout(() => this.connect(), delay);
      };

      ws.onerror = () => ws.close();
    } catch {
      setTimeout(() => this.connect(), 2000);
    }
  }

  private dispatch(type: string, data: unknown) {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of [...set]) fn(data);
  }

  send(type: string, payload: Record<string, unknown> = {}) {
    const msg = JSON.stringify({ type, ...payload });
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(msg);
    } else {
      if (this.queue.length < 50) this.queue.push(msg);
    }
  }

  on(type: string, fn: Handler) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type)!.add(fn);
    return () => this.off(type, fn);
  }

  off(type: string, fn: Handler) {
    this.handlers.get(type)?.delete(fn);
  }

  subscribeStatus(fn: (s: SocketStatus) => void) {
    this.statusListeners.add(fn);
    fn(this.status);
    return () => this.statusListeners.delete(fn);
  }
}

export const chatSocket = new ChatSocket();

export function useSocketStatus(): SocketStatus {
  const [status, setStatus] = useState<SocketStatus>("idle");
  useEffect(() => {
    const unsub = chatSocket.subscribeStatus(setStatus);
    return () => {
      unsub();
    };
  }, []);
  return status;
}

export function useWsEvent<T = any>(type: string, handler: (data: T) => void) {
  useEffect(() => {
    const h = (data: any) => handler(data as T);
    chatSocket.on(type, h);
    return () => chatSocket.off(type, h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, handler]);
}
