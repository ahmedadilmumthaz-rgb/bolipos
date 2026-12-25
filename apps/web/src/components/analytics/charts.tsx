"use client";

import { type ReactNode } from "react";
import {
  ResponsiveContainer, LineChart, Line, AreaChart, Area, BarChart, Bar,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ScatterChart, Scatter, ZAxis,
} from "recharts";

import { Card, CardHeader, CardTitle, CardBody, EmptyState } from "@/components/ui";
import { formatCurrency } from "@/lib/currency";

export const CHART_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#f97316", "#38bdf8", "#ef4444", "#a855f7", "#14b8a6"];

export interface SeriesConfig {
  key: string;
  name: string;
  color?: string;
  kind?: "line" | "area";
  currency?: boolean;
}

interface ChartShellProps {
  title: string;
  subtitle?: ReactNode;
  empty?: boolean;
  emptyLabel?: string;
  height?: number;
  children: ReactNode;
}

function ChartShell({ title, subtitle, empty, emptyLabel, height = 260, children }: ChartShellProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {subtitle && <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>}
      </CardHeader>
      <CardBody>
        {empty ? (
          <div style={{ height }}>
            <EmptyState icon={null} title={emptyLabel || "No data"} description="Nothing in this period yet." />
          </div>
        ) : (
          <div style={{ height }}>
            {children}
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ChartTooltip({ active, payload, label, currency }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg bg-slate-900 text-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold mb-1">{label}</p>
      {payload.map((p: any, i: number) => (
        <p key={i} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: p.color || p.fill }} />
          {p.name}: {currency ? formatCurrency(Number(p.value)) : Number(p.value).toLocaleString()}
        </p>
      ))}
    </div>
  );
}

function PieTooltip({ active, payload, currency }: any) {
  if (!active || !payload?.length) return null;
  const p = payload[0];
  const total = (payload as any[])?.reduce((s: number, x: any) => s + (Number(x.value) || 0), 0) || 0;
  return (
    <div className="rounded-lg bg-slate-900 text-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold">{p.name}</p>
      <p>{currency ? formatCurrency(Number(p.value)) : Number(p.value).toLocaleString()}</p>
      <p className="text-slate-400">{(Number(p.value) / (total || 1)) * 100}%</p>
    </div>
  );
}

export function LineChartCard({
  title, subtitle, data, xKey, series, currency, height, color = "#6366f1",
}: {
  title: string; subtitle?: ReactNode; data: any[]; xKey: string;
  series: SeriesConfig[]; currency?: boolean; height?: number; color?: string;
}) {
  return (
    <ChartShell title={title} subtitle={subtitle} empty={!data || data.length === 0} height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey={xKey} tick={{ fontSize: 11 }} minTickGap={24} />
          <YAxis tick={{ fontSize: 11 }} width={56} />
          <Tooltip content={<ChartTooltip currency={currency} />} />
          {series.map((s) =>
            s.kind === "area" ? (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name}
                stroke={s.color || color} strokeWidth={2} fill={s.color || color} fillOpacity={0.15} />
            ) : (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.name}
                stroke={s.color || color} strokeWidth={2} dot={{ r: 2 }} activeDot={{ r: 4 }} />
            )
          )}
        </LineChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}

export function BarChartCard({
  title, subtitle, data, xKey, series, currency, height, color = "#6366f1",
}: {
  title: string; subtitle?: ReactNode; data: any[]; xKey: string;
  series: SeriesConfig[]; currency?: boolean; height?: number; color?: string;
}) {
  return (
    <ChartShell title={title} subtitle={subtitle} empty={!data || data.length === 0} height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
          <XAxis dataKey={xKey} tick={{ fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tick={{ fontSize: 11 }} width={56} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: "rgba(99,102,241,0.06)" }} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          {series.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color || color} radius={[4, 4, 0, 0]} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}

export function HorizontalBarCard({
  title, subtitle, data, xKey, valueKey, currency, height, color = "#f59e0b",
}: {
  title: string; subtitle?: ReactNode; data: any[]; xKey: string; valueKey: string;
  currency?: boolean; height?: number; color?: string;
}) {
  return (
    <ChartShell title={title} subtitle={subtitle} empty={!data || data.length === 0} height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 5, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
          <XAxis type="number" tick={{ fontSize: 11 }} />
          <YAxis type="category" dataKey={xKey} tick={{ fontSize: 11 }} width={130} />
          <Tooltip content={<ChartTooltip currency={currency} />} cursor={{ fill: "rgba(245,158,11,0.08)" }} />
          <Bar dataKey={valueKey} fill={color} radius={[0, 4, 4, 0]} barSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}

export function DonutChartCard({
  title, subtitle, data, nameKey = "name", valueKey = "value", currency, height = 260,
}: {
  title: string; subtitle?: ReactNode; data: any[]; nameKey?: string; valueKey?: string;
  currency?: boolean; height?: number;
}) {
  const hasData = data && data.some((d) => Number(d[valueKey]) > 0);
  return (
    <ChartShell title={title} subtitle={subtitle} empty={!hasData} height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie data={data} dataKey={valueKey} nameKey={nameKey} innerRadius={55} outerRadius={88} paddingAngle={3}>
            {data.map((d, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip content={<PieTooltip currency={currency} />} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        </PieChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}

export function ScatterChartCard({
  title, subtitle, data, xKey, yKey, xName, yName, height = 260,
}: {
  title: string; subtitle?: ReactNode; data: any[]; xKey: string; yKey: string;
  xName?: string; yName?: string; height?: number;
}) {
  return (
    <ChartShell title={title} subtitle={subtitle} empty={!data || data.length === 0} height={height}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 10, right: 16, left: 8, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis type="number" dataKey={xKey} name={xName || xKey} tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" />
          <YAxis type="number" dataKey={yKey} name={yName || yKey} tick={{ fontSize: 11 }} domain={[0, 100]} unit="%" width={48} />
          <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ active, payload }: any) => {
            if (!active || !payload?.length) return null;
            const p = payload[0].payload;
            return (
              <div className="rounded-lg bg-slate-900 text-white px-3 py-2 text-xs shadow-lg">
                <p className="font-semibold mb-1">{p.name}</p>
                <p>{xName || xKey}: {Number(p[xKey]).toFixed(1)}%</p>
                <p>{yName || yKey}: {Number(p[yKey]).toFixed(1)}%</p>
              </div>
            );
          }} />
          <ZAxis range={[60, 60]} />
          <Scatter data={data} fill="#6366f1" />
        </ScatterChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}
