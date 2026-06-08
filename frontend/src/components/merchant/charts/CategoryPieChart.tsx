import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';

interface CategoryPieChartProps {
  data: Array<{ name: string; value: number }>;
}

const COLORS = ['#ff2d55', '#7c4dff', '#22c55e', '#f5b94c', '#38bdf8'];

export function CategoryPieChart({ data }: CategoryPieChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" outerRadius={105} label>
          {data.map((entry, index) => (
            <Cell key={entry.name} fill={COLORS[index % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip contentStyle={{ background: '#121824', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
