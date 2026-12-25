import { useEffect, useState } from "react";
import { io, Socket } from "socket.io-client";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000/ws";

type EventHandler = (data: any) => void;

class SocketClient {
  private socket: Socket | null = null;
  private listeners = new Map<string, Set<EventHandler>>();

  connect(token: string) {
    if (this.socket?.connected) return;

    this.socket = io(WS_URL, {
      auth: {token},
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionDelay: 5000,
    });

    this.socket.on("connect", () => {
      console.log("WS connected");
      const handlers = this.listeners.get("connect");
      if (handlers) handlers.forEach((fn) => fn(undefined));
    });

    this.socket.on("disconnect", () => {
      console.log("WS disconnected");
      const handlers = this.listeners.get("disconnect");
      if (handlers) handlers.forEach((fn) => fn(undefined));
    });

    // Forward all events to listeners
    this.socket.onAny((event, data) => {
      const handlers = this.listeners.get(event);
      if (handlers) {
        handlers.forEach((fn) => fn(data));
      }
    });
  }

  on(event: string, handler: EventHandler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);

    return () => {
      this.listeners.get(event)?.delete(handler);
    };
  }

  emit(event: string, data?: any) {
    this.socket?.emit(event, data);
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket = null;
  }

  get connected() {
    return this.socket?.connected ?? false;
  }
}

export const socketClient = new SocketClient();

export function useSocketEvent(event: string, handler: EventHandler) {
  useEffect(() => {
    const unsubscribe = socketClient.on(event, handler);
    return unsubscribe;
  }, [event, handler]);
}

export function useSocketConnected() {
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    setConnected(socketClient.connected);

    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    const unsubConnect = socketClient.on("connect", onConnect);
    const unsubDisconnect = socketClient.on("disconnect", onDisconnect);

    return () => {
      unsubConnect();
      unsubDisconnect();
    };
  }, []);

  return connected;
}
