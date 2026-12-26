import { useState } from 'react'
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from 'recharts'
import { money, type Sale } from './core'

const labels = { revenue: '销售额', profit: '毛利', qty: '销量' }
const dateLabel = (value: string) => value.slice(5).replace('-', '/')
export default function SalesChart({ rows }: { rows: (Sale & { date: string })[] }) {
  const [metric, select] = useState<keyof Sale>('revenue')
  const format = (n: number) => (metric === 'qty' ? n + ' 件' : money(n))
  const low = rows.some((x) => x[metric] < 0)
  return (
    <div className="chartWrap">
      <div className="between wrap">
        <h2>每日走势</h2>
        <div className="engine">
          {(Object.keys(labels) as (keyof Sale)[]).map((k) => (
            <button key={k} onClick={() => select(k)} aria-pressed={metric === k}>
              {labels[k]}
            </button>
          ))}
        </div>
      </div>
      <div className="chart" aria-label={'近 ' + rows.length + ' 天' + labels[metric] + '趋势'}>
        <ResponsiveContainer width="100%" height="100%" debounce={45}>
          <AreaChart data={rows} margin={{ left: 0, top: 14, right: 14, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#e8eae5" strokeDasharray="3 3" />
            <XAxis
              dataKey="date"
              tickFormatter={dateLabel}
              axisLine={false}
              tickLine={false}
              minTickGap={34}
              tickMargin={11}
              tick={{ fontSize: 11, fill: '#81847c' }}
            />
            <YAxis
              width={62}
              tickMargin={8}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v) => (metric === 'qty' ? String(v) : '¥' + (v / 100).toLocaleString('zh-CN'))}
              tick={{ fontSize: 11, fill: '#777a73' }}
            />
            <Tooltip
              cursor={{ stroke: '#9fa79d', strokeDasharray: '3 2' }}
              labelFormatter={(v) => String(v)}
              formatter={(v) => [format(Number(v)), labels[metric]]}
              isAnimationActive={false}
              contentStyle={{
                borderRadius: 7,
                borderColor: '#e2e3df',
                fontSize: 12,
                boxShadow: '0 5px 20px #23241f0b',
              }}
            />
            {low && <ReferenceLine y={0} stroke="#9d8c88" />}
            <Area
              type="linear"
              dataKey={metric}
              strokeWidth={2}
              stroke="#426651"
              fill="#f0f4ee"
              fillOpacity={0.84}
              isAnimationActive={false}
              dot={false}
              activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
