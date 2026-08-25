import { ReactNode } from 'react';

interface StatsCardProps {
  icon: ReactNode;
  title: string;
  value: string;
  color: 'blue' | 'green' | 'purple' | 'amber';
}

export default function StatsCard({ icon, title, value, color }: StatsCardProps) {
  const valueColorClasses = {
    blue: 'from-blue-600 to-cyan-600',
    green: 'from-green-600 to-emerald-600',
    purple: 'from-violet-600 to-fuchsia-600',
    amber: 'from-amber-500 to-orange-500'
  };

  const bgClasses = {
    blue: 'bg-blue-600/10',
    green: 'bg-green-600/10',
    purple: 'bg-violet-600/10',
    amber: 'bg-amber-500/10'
  };

  const iconColorClasses = {
    blue: 'text-blue-400',
    green: 'text-emerald-400',
    purple: 'text-fuchsia-400',
    amber: 'text-amber-400'
  };

  return (
    <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
      <div className="flex items-center justify-between mb-2">
        <div className={`p-2 rounded-lg ${bgClasses[color]}`}>
          <div className={iconColorClasses[color]}>
            {icon}
          </div>
        </div>
      </div>
      <p className="text-slate-400 text-sm mb-1">{title}</p>
      <p className={`text-2xl font-bold bg-gradient-to-br ${valueColorClasses[color]} bg-clip-text text-transparent`}>
        {value}
      </p>
    </div>
  );
}
