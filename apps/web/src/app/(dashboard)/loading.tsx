export default function DashboardLoading() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto animate-pulse">
      {/* Header Skeleton */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-800">
        <div className="space-y-2">
          <div className="h-8 w-64 bg-slate-800 rounded-lg" />
          <div className="h-4 w-96 bg-slate-900 rounded" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-28 bg-slate-800 rounded-lg" />
          <div className="h-9 w-32 bg-slate-800 rounded-lg" />
        </div>
      </div>

      {/* Cards Grid Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-slate-800/80 bg-slate-900/40 p-4 space-y-3"
          >
            <div className="flex justify-between items-center">
              <div className="h-3 w-24 bg-slate-800 rounded" />
              <div className="w-8 h-8 rounded-lg bg-slate-850" />
            </div>
            <div className="h-6 w-20 bg-slate-800 rounded" />
          </div>
        ))}
      </div>

      {/* Body Content Skeleton */}
      <div className="h-96 rounded-xl border border-slate-800/80 bg-slate-900/40 p-6 space-y-4">
        <div className="h-5 w-48 bg-slate-800 rounded" />
        <div className="h-4 w-72 bg-slate-900 rounded" />
        <div className="h-64 w-full bg-slate-950/60 rounded-lg border border-slate-850" />
      </div>
    </div>
  );
}
