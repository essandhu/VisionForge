import { useState } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";
import type { PerClassMetric } from "../../lib/runs";

type ChartMetric = 'precision' | 'recall' | 'f1';

interface PerClassBarChartProps {
  data: PerClassMetric[];
  metric?: ChartMetric;
  onBarClick?: (classIndex: number) => void;
}

const METRIC_LABELS: Record<ChartMetric, string> = {
  precision: 'Precision',
  recall: 'Recall',
  f1: 'F1',
};

const BAR_COLORS: Record<ChartMetric, string> = {
  precision: '#a78bfa',
  recall: '#34d399',
  f1: '#3b82f6',
};

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
  metric: ChartMetric;
}

function CustomTooltip({ active, payload, label, metric }: TooltipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-gray-800 border border-gray-700 rounded px-3 py-2 text-xs shadow-lg">
      <div className="font-medium text-gray-200 mb-1">{label}</div>
      <div className="text-gray-400">
        {METRIC_LABELS[metric]}:{' '}
        <span className="text-white font-medium">
          {(payload[0].value * 100).toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

export function PerClassBarChart({
  data,
  metric: initialMetric = 'f1',
  onBarClick,
}: PerClassBarChartProps) {
  const [metric, setMetric] = useState<ChartMetric>(initialMetric);

  // Sort descending by selected metric for readability
  const sorted = [...data].sort((a, b) => b[metric] - a[metric]);

  // Scale chart height with number of classes, minimum 300px
  const chartHeight = Math.max(300, sorted.length * 28);

  // Bar click handler receives the BarRectangleItem; payload contains the original data row
  function handleBarClick(barItem: { payload?: PerClassMetric }) {
    if (barItem.payload) {
      onBarClick?.(barItem.payload.class_index);
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Metric selector */}
      <div className="flex items-center gap-2 mb-3 px-1">
        <span className="text-xs text-gray-500">Show:</span>
        {(Object.keys(METRIC_LABELS) as ChartMetric[]).map((m) => (
          <button
            key={m}
            onClick={() => setMetric(m)}
            className={`px-2 py-0.5 rounded text-xs font-medium transition-colors ${
              metric === m
                ? 'bg-gray-700 text-white'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            {METRIC_LABELS[m]}
          </button>
        ))}
      </div>

      {/* Scrollable chart area */}
      <div className="flex-1 overflow-y-auto">
        <div style={{ height: chartHeight, minHeight: 300 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sorted}
              layout="vertical"
              margin={{ top: 4, right: 20, bottom: 4, left: 8 }}
            >
              <XAxis
                type="number"
                domain={[0, 1]}
                tickFormatter={(v: number) => `${(v * 100).toFixed(0)}%`}
                tick={{ fontSize: 10, fill: '#9ca3af' }}
                axisLine={{ stroke: '#374151' }}
                tickLine={{ stroke: '#374151' }}
              />
              <YAxis
                type="category"
                dataKey="class_name"
                width={100}
                tick={{ fontSize: 11, fill: '#9ca3af' }}
                axisLine={{ stroke: '#374151' }}
                tickLine={false}
              />
              <Tooltip
                content={(props) => (
                  <CustomTooltip
                    active={props.active}
                    payload={props.payload as Array<{ value: number }>}
                    label={props.label as string}
                    metric={metric}
                  />
                )}
                cursor={{ fill: 'rgba(255,255,255,0.04)' }}
              />
              <Bar
                dataKey={metric}
                radius={[0, 3, 3, 0]}
                cursor={onBarClick ? 'pointer' : 'default'}
                onClick={(barItem) => handleBarClick(barItem as { payload?: PerClassMetric })}
              >
                {sorted.map((entry) => (
                  <Cell
                    key={`cell-${entry.class_index}`}
                    fill={BAR_COLORS[metric]}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
