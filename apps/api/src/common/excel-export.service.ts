import { Injectable } from "@nestjs/common";
import * as ExcelJS from "exceljs";

@Injectable()
export class ExcelExportService {
  async createWorkbook(columns: { header: string; key: string; width?: number }[], rows: any[], sheetName: string = "Sheet1") {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(sheetName);

    sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 15 }));

    // Style header row
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF4F46E5" } };
    headerRow.alignment = { vertical: "middle", horizontal: "center" };
    headerRow.height = 20;

    // Add data rows
    rows.forEach((row) => sheet.addRow(row));

    // Auto-filter
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } };

    return workbook;
  }

  async toBuffer(workbook: ExcelJS.Workbook): Promise<Buffer> {
    const buf = await workbook.xlsx.writeBuffer();
    return Buffer.from(buf);
  }
}
