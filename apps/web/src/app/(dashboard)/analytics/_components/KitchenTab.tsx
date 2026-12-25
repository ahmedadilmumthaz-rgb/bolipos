"use client";

import { useCallback, useEffect, useState } from "react";
import { Activity, ChefHat, Clock3, Download, Flame, ListChecks, Sparkles, TimerReset } from "lucide-react";

import { api } from "@/lib/api";
import { StatCard, Card, CardHeader, CardTitle, CardBody, EmptyState, Skeleton, TableContainer, TableScroll, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { LineChartCard, BarChartCard, HorizontalBarCard, DonutChartCard } from "@/components/analytics/charts";
import { InsightCard, type Insight } from "./AiInsightsTab";
import { exportCsv, type KitchenResponse } from "./shared";

export default function KitchenTab({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [data, setData] = useState<KitchenResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<KitchenResponse>(`/analytics/kitchen?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && !data) return <Skeleton className="h-72 w-full" />;
  if (!data) return <EmptyState icon={<ChefHat className="w-8 h-8" />} title="No kitchen data" />;

  const s = data.summary;

  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard label="Orders" value={s.total} icon={<ListChecks className="w-5 h-5" />} />
        <StatCard label="Served" value={s.served} icon={<ChefHat className="w-5 h-5" />} variant="success" />
        <StatCard label="Avg Prep Time" value={`${s.avgPrepMin} min`} icon={<Clock3 className="w-5 h-5" />} />
        <StatCard label="Delayed" value={s.delayed} icon={<TimerReset className="w-5 h-5" />} variant={s.delayed > 0 ? "warning" : "default"} />
        <StatCard label="Delay Rate" value={`${s.delayRate}%`} icon={<TimerReset className="w-5 h-5" />} />
        <StatCard label="Completion Rate" value={`${s.completionRate}%`} icon={<ListChecks className="w-5 h-5" />} variant="success" />
        <StatCard label="Utilization" value={`${s.utilization}%`} icon={<ChefHat className="w-5 h-5" />} variant="info" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <LineChartCard title="Average Prep Time" subtitle="Per day (served orders only)"
          data={data.avgPrepSeries} xKey="date"
          series={[{ key: "avgPrepMin", name: "Avg Prep (min)", color: "#f97316" }]} height={280} />
        <BarChartCard title="Orders Per Hour" data={data.ordersPerHour} xKey="label"
          series={[{ key: "value", name: "Orders", color: "#f97316" }]} height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <BarChartCard title="Predicted Rush Hours" subtitle="Avg orders per hour (est. peak windows)"
          data={data.rushHours} xKey="label"
          series={[{ key: "avg", name: "Avg Orders", color: "#8b5cf6" }]} height={280} />
        <HorizontalBarCard title="Top Selling Dishes" data={data.topDishes} xKey="name" valueKey="qty" color="#f97316" height={280} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <HorizontalBarCard title="Slowest Dishes" subtitle="By average prep time"
          data={data.slowestDishes} xKey="name" valueKey="avgPrepMin" color="#ef4444" height={280} />
        <DonutChartCard title="Orders by Status"
          data={Object.entries(data.statusCounts).map(([name, value]) => ({ name, value }))} height={280} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Kitchen Stations</CardTitle>
          <button
              onClick={() => exportCsv("kitchen-stations.csv", [
                { key: "name", label: "Station" }, { key: "total", label: "Orders" }, { key: "served", label: "Served" },
                { key: "avgPrepMin", label: "Avg Prep Min" }, { key: "delayed", label: "Delayed" }, { key: "load", label: "In Queue" },
              ], data.stations)}
              className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 flex items-center gap-1">
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
          </CardHeader>
          <CardBody>
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Station</Th><Th>Orders</Th><Th>Served</Th><Th>Avg Prep</Th><Th>Delayed</Th><Th>Utilization</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {data.stations.map((st) => (
                      <Tr key={st.id}>
                        <Td className="font-semibold text-slate-700">
                          <div className="flex items-center gap-2">
                            {st.name}
                            {st.bottleneck && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400">
                                <Flame className="w-3 h-3" /> Bottleneck
                              </span>
                            )}
                          </div>
                        </Td>
                        <Td>{st.total}</Td>
                        <Td>{st.served}</Td>
                        <Td>{st.avgPrepMin} min</Td>
                        <Td className={st.delayed > 0 ? "text-amber-600" : ""}>{st.delayed}</Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <div className="h-2 w-20 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full bg-orange-500 rounded-full" style={{ width: `${Math.min(st.utilization, 100)}%` }} />
                            </div>
                            <span className="text-xs text-slate-500">{st.utilization}%</span>
                          </div>
                        </Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          </CardBody>
        </Card>

      {data.prepRiskDishes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Prep Risk Dishes</CardTitle>
            <span className="text-xs text-slate-500">Late on ≥40% of served items</span>
          </CardHeader>
          <CardBody>
            <TableContainer>
              <TableScroll>
                <Table>
                  <THead>
                    <Tr>
                      <Th>Dish</Th><Th>Qty Served</Th><Th>Avg Prep</Th><Th>Delayed</Th><Th>Delay Rate</Th>
                    </Tr>
                  </THead>
                  <TBody>
                    {data.prepRiskDishes.map((d) => (
                      <Tr key={d.name}>
                        <Td className="font-semibold text-slate-700">{d.name}</Td>
                        <Td>{d.qty}</Td>
                        <Td>{d.avgPrepMin} min</Td>
                        <Td className="text-amber-600">{d.delayed}</Td>
                        <Td className="text-red-600 font-semibold">{d.delayRate}%</Td>
                      </Tr>
                    ))}
                  </TBody>
                </Table>
              </TableScroll>
            </TableContainer>
          </CardBody>
        </Card>
      )}

      <AiKitchenInsights startDate={startDate} endDate={endDate} outletQuery={outletQuery} />
    </div>
  );
}

function AiKitchenInsights({ startDate, endDate, outletQuery }: { startDate: string; endDate: string; outletQuery: string }) {
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    setLoading(true);
    api.get<{ insights: Insight[] }>(`/ai-insights/kitchen?startDate=${startDate}&endDate=${endDate}${outletQuery}`)
      .then((r) => setInsights(r.insights))
      .catch(() => setInsights([]))
      .finally(() => setLoading(false));
  }, [startDate, endDate, outletQuery]);

  useEffect(() => { load(); }, [load]);

  if (loading && insights == null) return <Skeleton className="h-40 w-full" />;
  if (!insights || insights.length === 0) return null;

  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <Sparkles className="w-4 h-4 text-sales" />
        <h3 className="font-semibold text-slate-800 dark:text-slate-100">Kitchen AI Recommendations</h3>
        <span className="text-xs text-slate-400 flex items-center gap-1"><Activity className="w-3.5 h-3.5" /> Predictive insights from real kitchen data</span>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {insights.map((insight) => (
          <InsightCard key={insight.id} insight={insight} />
        ))}
      </div>
    </div>
  );
}
