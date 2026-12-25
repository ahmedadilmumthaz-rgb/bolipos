import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";
import { CreateIngredientDto } from "./dto/create-ingredient.dto";
import { UpdateIngredientDto } from "./dto/update-ingredient.dto";

@Injectable()
export class IngredientsService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    return this.prisma.ingredient.findMany({
      where: { tenantId },
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string, tenantId: string) {
    const ingredient = await this.prisma.ingredient.findFirst({
      where: { id, tenantId },
    });
    if (!ingredient) throw new NotFoundException("Ingredient not found");
    return ingredient;
  }

  async create(tenantId: string, data: CreateIngredientDto) {
    return this.prisma.ingredient.create({
      data: { ...data, tenantId },
    });
  }

  async update(id: string, tenantId: string, data: UpdateIngredientDto) {
    await this.findOne(id, tenantId);
    return this.prisma.ingredient.update({
      where: { id },
      data,
    });
  }

  async remove(id: string, tenantId: string) {
    await this.findOne(id, tenantId);
    return this.prisma.ingredient.delete({ where: { id } });
  }
}
