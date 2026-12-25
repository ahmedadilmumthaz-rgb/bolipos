import { WebSocketGateway, WebSocketServer, OnGatewayConnection, OnGatewayDisconnect } from "@nestjs/websockets";
import { Server, Socket } from "socket.io";
import { CustomerDisplayService } from "./customer-display.service";
import { CartBroadcastService } from "../../common/cart-broadcast.service";

@WebSocketGateway({
  namespace: "/customer-display",
  cors: { origin: "*", credentials: false },
})
export class CustomerDisplayGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;

  constructor(
    private displayService: CustomerDisplayService,
    private cartBroadcast: CartBroadcastService,
  ) {
    this.cartBroadcast.onCartUpdate(({ tenantId, cart }) => {
      this.server.to(`display:${tenantId}`).emit("cart:update", cart);
    });
  }

  async handleConnection(client: Socket) {
    const token = client.handshake.query?.token as string;
    if (!token) { client.disconnect(); return; }

    try {
      const tenant = await this.displayService.verifyToken(token);
      client.join(`display:${tenant.tenantId}`);
      client.emit("display:init", { businessName: tenant.businessName, gstRegNo: tenant.gstRegNo });
    } catch {
      client.emit("display:error", "Invalid token");
      client.disconnect();
    }
  }

  handleDisconnect(_client: Socket) {}
}
