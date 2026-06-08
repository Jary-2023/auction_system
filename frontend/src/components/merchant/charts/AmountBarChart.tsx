import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

interface AmountBarChartProps {
  data: Array<{ name: string; viewers: number; bids: number; amount: number }>;
}

export function AmountBarChart({ data }: AmountBarChartProps) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <XAxis dataKey="name" stroke="#64748b" />
        <YAxis stroke="#64748b" />
        <Tooltip contentStyle={{ background: '#121824', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 12 }} />
        <Bar dataKey="amount" fill="#ff2d55" radius={[8, 8, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
