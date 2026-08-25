import { Clock } from 'lucide-react';

interface Activity {
  activity: string;
  timestamp: Date;
}

interface ActivityLogProps {
  activities: Activity[];
}

export default function ActivityLog({ activities }: ActivityLogProps) {
  const formatTime = (date: Date) => {
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  return (
    <div className="bg-slate-800 rounded-xl p-6 border border-slate-700 shadow-xl">
      <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
        <Clock className="w-5 h-5 text-green-500" />
        Activity Log
      </h3>
      <div className="space-y-2 max-h-96 overflow-y-auto">
        {activities.length > 0 ? (
          activities.map((activity, index) => (
            <div
              key={index}
              className="p-3 bg-slate-900 rounded-lg border border-slate-700 hover:border-slate-600 transition-colors"
            >
              <div className="flex justify-between items-center">
                <span className="text-slate-300 font-medium">{activity.activity}</span>
                <span className="text-slate-500 text-xs">{formatTime(activity.timestamp)}</span>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-8">
            <Clock className="w-12 h-12 text-slate-600 mx-auto mb-2" />
            <p className="text-slate-400 text-sm">No activities logged yet</p>
          </div>
        )}
      </div>
    </div>
  );
}
