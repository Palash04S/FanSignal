import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
} from "recharts";
export default function FormChart({ form }: { form: number[] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart
        data={form.map((rating, i) => ({ rating, game: "M" + (i + 1) }))}
      >
        <XAxis dataKey="game" stroke="#939ba5" fontSize={12} />
        <YAxis domain={[0, 10]} width={27} stroke="#939ba5" fontSize={12} />
        <Tooltip
          cursor={{ fill: "#383c3c" }}
          contentStyle={{ background: "#242829", border: 0 }}
        />
        <Bar dataKey="rating" radius={[4, 4, 0, 0]}>
          {form.map((_, i) => (
            <Cell key={i} fill={i === 4 ? "#c2f663" : "#738d47"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
