import { Module } from "@nestjs/common";
import { EmailTemplatesController } from "./email-templates.controller";

@Module({
  controllers: [EmailTemplatesController],
})
export class EmailTemplatesModule {}
