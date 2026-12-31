import { CreateGoodsReceiptDto } from "./create-receipt.dto";

/**
 * Direct receiving uses the same unified receiving/costing payload as PO
 * receiving. invoiceNumber is required by the service (validated there so the
 * same DTO can be used for preview calls).
 */
export class CreateDirectReceiptDto extends CreateGoodsReceiptDto {}
