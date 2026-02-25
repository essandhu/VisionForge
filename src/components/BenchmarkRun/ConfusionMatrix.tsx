import { useMemo, useState } from "react";
import { Stage, Layer, Rect, Text, Group } from "react-konva";

interface ConfusionMatrixProps {
  matrix: number[][];
  classNames: string[];
  onCellClick: (trueClass: number, predClass: number) => void;
  selectedCell?: { trueClass: number; predClass: number } | null;
}

// Tooltip state
interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  trueLabel: string;
  predLabel: string;
  count: number;
}

export function ConfusionMatrix({
  matrix,
  classNames,
  onCellClick,
  selectedCell,
}: ConfusionMatrixProps) {
  const n = matrix.length;
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    trueLabel: "",
    predLabel: "",
    count: 0,
  });

  // Dynamic scaling: 40px for 10 classes, 8px min for 80+ classes
  const cellSize = Math.min(40, Math.max(8, Math.floor(600 / Math.max(n, 1))));

  // Label margin — reserve space on left for true class labels, top for predicted labels
  const labelMargin = 100;
  // For large matrices, rotate predicted labels 45 degrees
  const rotatePredLabels = n > 20;

  // Canvas dimensions
  const canvasWidth = labelMargin + cellSize * n + 20; // 20px padding on right
  const canvasHeight = labelMargin + cellSize * n + 20; // 20px padding on bottom

  // Compute max value for intensity scaling
  const maxVal = useMemo(() => {
    let max = 1;
    for (const row of matrix) {
      for (const v of row) {
        if (v > max) max = v;
      }
    }
    return max;
  }, [matrix]);

  // Memoize cell data to avoid re-computing every render
  const cells = useMemo(() => {
    const result: Array<{
      trueIdx: number;
      predIdx: number;
      count: number;
      x: number;
      y: number;
      fill: string;
      strokeColor: string | null;
    }> = [];

    for (let trueIdx = 0; trueIdx < n; trueIdx++) {
      for (let predIdx = 0; predIdx < n; predIdx++) {
        const count = matrix[trueIdx]?.[predIdx] ?? 0;
        const intensity = count / maxVal;

        let fill: string;
        if (count === 0) {
          fill = "#1f2937"; // gray-800
        } else if (trueIdx === predIdx) {
          // Diagonal — correct predictions: blue scale
          fill = `rgba(59, 130, 246, ${0.1 + intensity * 0.9})`;
        } else {
          // Off-diagonal — errors: red scale
          fill = `rgba(239, 68, 68, ${intensity * 0.8})`;
        }

        const x = labelMargin + predIdx * cellSize;
        const y = labelMargin + trueIdx * cellSize;

        result.push({
          trueIdx,
          predIdx,
          count,
          x,
          y,
          fill,
          strokeColor: null,
        });
      }
    }

    return result;
  }, [matrix, n, maxVal, cellSize, labelMargin]);

  // Font size scales with cell size, clamped to readable range
  const cellFontSize = Math.min(11, Math.max(7, cellSize * 0.35));
  const showCellText = cellSize >= 20;
  const labelFontSize = Math.min(11, Math.max(8, 11 - Math.floor(n / 20)));

  if (n === 0) {
    return (
      <div className="flex items-center justify-center h-32 text-sm text-gray-600">
        No matrix data
      </div>
    );
  }

  return (
    <div className="relative overflow-auto">
      <Stage width={canvasWidth} height={canvasHeight}>
        <Layer>
          {/* ----------------------------------------------------------------
              Axis title: "True Class" on left (rotated 90deg)
          ---------------------------------------------------------------- */}
          <Text
            x={10}
            y={labelMargin + (cellSize * n) / 2}
            text="True Class"
            fontSize={11}
            fill="#9ca3af"
            rotation={-90}
            offsetX={0}
            offsetY={0}
          />

          {/* ----------------------------------------------------------------
              Axis title: "Predicted Class" on top
          ---------------------------------------------------------------- */}
          <Text
            x={labelMargin + (cellSize * n) / 2}
            y={8}
            text="Predicted Class"
            fontSize={11}
            fill="#9ca3af"
            align="center"
          />

          {/* ----------------------------------------------------------------
              Y-axis labels (True class names, left side)
          ---------------------------------------------------------------- */}
          {classNames.slice(0, n).map((name, idx) => (
            <Text
              key={`y-label-${idx}`}
              x={labelMargin - 6}
              y={labelMargin + idx * cellSize + cellSize / 2 - labelFontSize / 2}
              text={name.length > 12 ? `${name.slice(0, 11)}…` : name}
              fontSize={labelFontSize}
              fill="#d1d5db"
              align="right"
              width={labelMargin - 12}
            />
          ))}

          {/* ----------------------------------------------------------------
              X-axis labels (Predicted class names, top)
          ---------------------------------------------------------------- */}
          {classNames.slice(0, n).map((name, idx) => {
            const cx = labelMargin + idx * cellSize + cellSize / 2;
            const label = name.length > 12 ? `${name.slice(0, 11)}…` : name;
            if (rotatePredLabels) {
              return (
                <Text
                  key={`x-label-${idx}`}
                  x={cx + labelFontSize / 2}
                  y={labelMargin - 8}
                  text={label}
                  fontSize={labelFontSize}
                  fill="#d1d5db"
                  rotation={-45}
                />
              );
            }
            return (
              <Text
                key={`x-label-${idx}`}
                x={cx}
                y={labelMargin - labelFontSize - 6}
                text={label}
                fontSize={labelFontSize}
                fill="#d1d5db"
                align="center"
                width={cellSize}
                offsetX={cellSize / 2}
              />
            );
          })}

          {/* ----------------------------------------------------------------
              Grid cells
          ---------------------------------------------------------------- */}
          {cells.map(({ trueIdx, predIdx, count, x, y, fill }) => {
            const isSelected =
              selectedCell?.trueClass === trueIdx &&
              selectedCell?.predClass === predIdx;

            return (
              <Group key={`${trueIdx}-${predIdx}`}>
                <Rect
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  fill={fill}
                  stroke={isSelected ? "#ffffff" : "#374151"}
                  strokeWidth={isSelected ? 2 : 0.5}
                  onClick={() => onCellClick(trueIdx, predIdx)}
                  onMouseEnter={(e) => {
                    const stage = e.target.getStage();
                    if (stage) {
                      stage.container().style.cursor = "pointer";
                    }
                    const trueLabel = classNames[trueIdx] ?? `Class ${trueIdx}`;
                    const predLabel = classNames[predIdx] ?? `Class ${predIdx}`;
                    setTooltip({
                      visible: true,
                      x: x + cellSize + 6,
                      y: y,
                      trueLabel,
                      predLabel,
                      count,
                    });
                  }}
                  onMouseLeave={(e) => {
                    const stage = e.target.getStage();
                    if (stage) {
                      stage.container().style.cursor = "default";
                    }
                    setTooltip((prev) => ({ ...prev, visible: false }));
                  }}
                />
                {/* Cell count text — only shown when cell is large enough */}
                {showCellText && count > 0 && (
                  <Text
                    x={x}
                    y={y + cellSize / 2 - cellFontSize / 2}
                    width={cellSize}
                    text={count > 9999 ? "9999+" : String(count)}
                    fontSize={cellFontSize}
                    fill="#ffffff"
                    align="center"
                    listening={false}
                  />
                )}
              </Group>
            );
          })}

          {/* ----------------------------------------------------------------
              Hover tooltip overlay
          ---------------------------------------------------------------- */}
          {tooltip.visible && (
            <Group x={tooltip.x} y={tooltip.y} listening={false}>
              <Rect
                x={0}
                y={0}
                width={180}
                height={52}
                fill="#111827"
                stroke="#374151"
                strokeWidth={1}
                cornerRadius={4}
              />
              <Text
                x={6}
                y={8}
                text={`True: ${tooltip.trueLabel}`}
                fontSize={10}
                fill="#d1d5db"
                width={168}
              />
              <Text
                x={6}
                y={22}
                text={`Pred: ${tooltip.predLabel}`}
                fontSize={10}
                fill="#d1d5db"
                width={168}
              />
              <Text
                x={6}
                y={36}
                text={`Count: ${tooltip.count}`}
                fontSize={10}
                fill="#9ca3af"
                width={168}
              />
            </Group>
          )}
        </Layer>
      </Stage>
    </div>
  );
}
