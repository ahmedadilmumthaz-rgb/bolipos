import { Injectable } from "@nestjs/common";
import { Subject } from "rxjs";

@Injectable()
export class CartBroadcastService {
  private subject = new Subject<{ tenantId: string; cart: any }>();

  emit(tenantId: string, cart: any) {
    this.subject.next({ tenantId, cart });
  }

  onCartUpdate(callback: (data: { tenantId: string; cart: any }) => void) {
    return this.subject.subscribe(callback);
  }
}
