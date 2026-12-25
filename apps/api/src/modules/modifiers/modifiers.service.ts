import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { CreateModifierGroupDto } from "./dto/create-group.dto";
import { UpdateModifierGroupDto } from "./dto/update-group.dto";
import { AddModifierDto } from "./dto/add-modifier.dto";
import { UpdateModifierDto } from "./dto/update-modifier.dto";

@Injectable()
export class ModifiersService {
  constructor(private prisma: PrismaService) {}

  async getGroups(tenantId: string, productId?: string) {
    const where: any = { tenantId };
    if (productId) where.productId = productId;
    return this.prisma.modifierGroup.findMany({
      where,
      include: { modifiers: { orderBy: { sortOrder: "asc" } } },
      orderBy: { sortOrder: "asc" },
    });
  }

  async createGroup(tenantId: string, data: CreateModifierGroupDto) {
    return this.prisma.modifierGroup.create({
      data: { ...data, tenantId },
      include: { modifiers: true },
    });
  }

  async updateGroup(id: string, tenantId: string, data: UpdateModifierGroupDto) {
    const group = await this.prisma.modifierGroup.findFirst({
      where: { id, tenantId },
    });
    if (!group) throw new NotFoundException("Modifier group not found");
    return this.prisma.modifierGroup.update({
      where: { id },
      data,
      include: { modifiers: true },
    });
  }

  async removeGroup(id: string, tenantId: string) {
    const group = await this.prisma.modifierGroup.findFirst({
      where: { id, tenantId },
    });
    if (!group) throw new NotFoundException("Modifier group not found");
    return this.prisma.modifierGroup.delete({ where: { id } });
  }

  async addModifier(groupId: string, tenantId: string, data: AddModifierDto) {
    const group = await this.prisma.modifierGroup.findFirst({
      where: { id: groupId, tenantId },
    });
    if (!group) throw new NotFoundException("Modifier group not found");
    return this.prisma.modifier.create({
      data: { ...data, modifierGroupId: groupId },
    });
  }

  async updateModifier(id: string, tenantId: string, data: UpdateModifierDto) {
    const modifier = await this.prisma.modifier.findFirst({
      where: { id },
      include: { modifierGroup: true },
    });
    if (!modifier || modifier.modifierGroup.tenantId !== tenantId) {
      throw new NotFoundException("Modifier not found");
    }
    return this.prisma.modifier.update({
      where: { id },
      data,
    });
  }

  async removeModifier(id: string, tenantId: string) {
    const modifier = await this.prisma.modifier.findFirst({
      where: { id },
      include: { modifierGroup: true },
    });
    if (!modifier || modifier.modifierGroup.tenantId !== tenantId) {
      throw new NotFoundException("Modifier not found");
    }
    return this.prisma.modifier.delete({ where: { id } });
  }
}
