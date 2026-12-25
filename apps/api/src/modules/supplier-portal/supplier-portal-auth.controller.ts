import { Controller, Post, Body, BadRequestException } from "@nestjs/common";
import * as bcrypt from "bcrypt";
import * as crypto from "crypto";
import { JwtService } from "@nestjs/jwt";
import { PrismaService } from "../../common/prisma.service";
import { MailService } from "../../common/mail.service";

@Controller("portal/auth")
export class SupplierPortalAuthController {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private mailService: MailService,
  ) {}

  @Post("login")
  async login(@Body() body: { email: string; password: string }) {
    const email = body.email?.trim().toLowerCase();
    if (!email || !body.password) throw new BadRequestException("Email and password are required");

    const supplierUser = await this.prisma.supplierUser.findUnique({
      where: { email },
      include: { supplier: true },
    });
    if (!supplierUser) throw new BadRequestException("Invalid credentials");
    if (!supplierUser.isActive) throw new BadRequestException("Supplier account is suspended");

    const valid = await bcrypt.compare(body.password, supplierUser.password);
    if (!valid) throw new BadRequestException("Invalid credentials");

    const token = this.jwtService.sign({
      sub: supplierUser.id,
      supplierId: supplierUser.supplierId,
      tenantId: supplierUser.supplier.tenantId,
      portal: "supplier",
    });

    return {
      accessToken: token,
      supplier: {
        id: supplierUser.supplierId,
        name: supplierUser.supplier.name,
        email: supplierUser.email,
        phone: supplierUser.supplier.phone,
        boatName: supplierUser.supplier.boatName,
        island: supplierUser.supplier.island,
      },
    };
  }

  @Post("forgot-password")
  async forgotPassword(@Body() body: { email: string }) {
    const email = body.email?.trim().toLowerCase();
    if (!email) throw new BadRequestException("Email is required");

    const supplierUser = await this.prisma.supplierUser.findUnique({
      where: { email },
      include: { supplier: true },
    });
    if (!supplierUser) throw new BadRequestException("No supplier account found with that email");

    const resetToken = crypto.randomBytes(24).toString("hex");
    await this.prisma.supplierUser.update({
      where: { id: supplierUser.id },
      data: {
        resetToken,
        resetTokenExpires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      },
    });

    const resetLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/portal/reset-password?token=${resetToken}`;
    try {
      await this.mailService.sendTenantMail(
        supplierUser.supplier.tenantId,
        email,
        `Reset your supplier password — ${supplierUser.supplier.name}`,
        `<p>Hello,</p><p>Click the link below to reset your supplier portal password. It expires in 1 hour.</p><p><a href="${resetLink}">${resetLink}</a></p><p>If you didn't request this, you can ignore this email.</p>`,
      );
    } catch (err: any) {
      // Fail safely: record a diagnostic event without revealing configuration.
      console.error(`[mail] supplier reset not sent for tenant ${supplierUser.supplier.tenantId}: ${err?.message || err}`);
    }

    return { message: "If an account exists for that email, a reset link has been sent." };
  }

  @Post("reset-password")
  async resetPassword(@Body() body: { token: string; password: string }) {
    if (!body.token || !body.password) throw new BadRequestException("Token and new password are required");
    if (body.password.length < 6) throw new BadRequestException("Password must be at least 6 characters");

    const supplierUser = await this.prisma.supplierUser.findFirst({
      where: { resetToken: body.token, resetTokenExpires: { gte: new Date() } },
    });
    if (!supplierUser) throw new BadRequestException("Invalid or expired reset token");

    await this.prisma.supplierUser.update({
      where: { id: supplierUser.id },
      data: {
        password: await bcrypt.hash(body.password, 12),
        resetToken: null,
        resetTokenExpires: null,
      },
    });

    return { message: "Password updated. You can now sign in." };
  }
}