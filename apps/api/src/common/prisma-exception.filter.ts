import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Response } from "express";

/**
 * Turns raw Prisma errors into actionable HTTP responses instead of generic
 * 500s. In particular P2022 (missing column) usually means pending migrations.
 * Also catches all other exceptions so Nest HTTP errors (401/400/403…) are
 * preserved when this global filter is installed.
 */
@Catch()
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("PrismaExceptionFilter");

  catch(exception: any, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (typeof exception?.getStatus === "function") {
      const status = exception.getStatus();
      const body = typeof exception.getResponse === "function" ? exception.getResponse() : exception.message;
      return res.status(status).json(
        typeof body === "string"
          ? { statusCode: status, message: body }
          : { statusCode: status, ...(body as any) },
      );
    }
    const code = exception?.code;

    if (code === "P2022") {
      this.logger.error(`Schema out of date: ${exception.message}`);
      return res.status(HttpStatus.SERVICE_UNAVAILABLE).json({
        statusCode: 503,
        error: "Service Unavailable",
        message:
          "Database schema is out of date. Apply pending Prisma migrations (npx prisma db push or prisma migrate deploy), run npx prisma generate and restart the API.",
      });
    }
    if (code === "P2002") {
      return res.status(HttpStatus.CONFLICT).json({
        statusCode: 409,
        error: "Conflict",
        message: "A record with this unique value already exists.",
      });
    }
    if (code === "P2003") {
      return res.status(HttpStatus.CONFLICT).json({
        statusCode: 409,
        error: "Conflict",
        message: "This action references a record that does not exist or is still in use.",
      });
    }
    if (code === "P2025") {
      return res.status(HttpStatus.NOT_FOUND).json({
        statusCode: 404,
        error: "Not Found",
        message: "Record not found or no longer exists.",
      });
    }

    this.logger.error(`Prisma error ${code}: ${exception.message}`);
    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: "Internal server error",
      message: "Database error. Please contact support if this persists.",
    });
  }
}
