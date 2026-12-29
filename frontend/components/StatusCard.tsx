export function StatusCard({
  title,
  value,
  subtext,
}: {
  title: string;
  value: string;
  subtext?: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0b0f18] p-5">
      <p className="text-xs uppercase tracking-wider text-gray-500">{title}</p>
      <p className="mt-2 truncate text-lg font-semibold text-white">{value}</p>
      {subtext ? (
        <p className="mt-1 truncate text-xs text-gray-500">{subtext}</p>
      ) : null}
    </div>
  );
}
