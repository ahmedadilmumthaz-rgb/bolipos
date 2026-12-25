import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import * as jwt from "jsonwebtoken";
import { CartBroadcastService } from "./cart-broadcast.service";

interface JwtPayload {
  tenantId: string;
  sub: string;
  email: string;
}

interface AuthenticatedSocket extends Socket {
  tenantId?: string;
  userId?: string;
}

@WebSocketGateway({
  cors: {
    origin: [
      process.env.FRONTEND_URL || "http://localhost:3000",
      "http://localhost:3000",
      "http://localhost:4177",
    ].filter(Boolean),
    credentials: true,
  },
  namespace: "/ws",
})
export class EventsGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  constructor(private cartBroadcast: CartBroadcastService) {}

  handleConnection(client: AuthenticatedSocket) {
    const token = client.handshake.auth?.token;

    if (!token) {
      client.disconnect();
      return;
    }

    try {
      const payload = jwt.verify(
        token,
        process.env.JWT_SECRET || "ewity-dev-secret-change-in-prod"
      ) as JwtPayload;

      client.tenantId = payload.tenantId;
      client.userId = payload.sub;

      // Join tenant-specific room
      client.join(`tenant:${payload.tenantId}`);
      console.log(`WS connected: user=${payload.sub} tenant=${payload.tenantId}`);
    } catch {
      client.disconnect();
    }
  }

  handleDisconnect(client: AuthenticatedSocket) {
    console.log(`WS disconnected: user=${client.userId}`);
  }

  // Emit helpers
  emitToTenant(tenantId: string, event: string, data: any) {
    this.server.to(`tenant:${tenantId}`).emit(event, data);
  }

  emitSaleUpdate(tenantId: string, sale: any) {
    this.emitToTenant(tenantId, "sale:created", sale);
  }

  emitStockUpdate(tenantId: string, productId: string, stock: number) {
    this.emitToTenant(tenantId, "stock:updated", { productId, stock });
  }

  emitTableUpdate(tenantId: string, table: any) {
    this.emitToTenant(tenantId, "table:updated", table);
  }

  emitReservationUpdate(tenantId: string, reservation: any) {
    this.emitToTenant(tenantId, "reservation:new", reservation);
  }

  @SubscribeMessage("cart:update")
  handleCartUpdate(client: any, cart: any) {
    if (client.tenantId) {
      this.cartBroadcast.emit(client.tenantId, cart);
    }
  }
}
