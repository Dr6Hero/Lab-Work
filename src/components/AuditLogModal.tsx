import { useEffect, useState } from 'react';
import { History, Loader2, Shield, X } from 'lucide-react';
import type { AuditLogEntry } from '../types';
import { fetchAuditLogsAcrossGroups, subscribeAuditLogs } from '../services/collabService';
import { getTimestampMillis } from '../lib/utils';

interface AuditLogModalProps {
  groupId?: string;
  groupName?: string;
  allGroupIds?: string[];
  onClose: () => void;
}

export function AuditLogModal({
  groupId,
  groupName,
  allGroupIds = [],
  onClose,
}: AuditLogModalProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    if (groupId) {
      const unsub = subscribeAuditLogs(
        groupId,
        (list) => {
          setEntries(list);
          setLoading(false);
        },
        () => setLoading(false)
      );
      return unsub;
    }

    let active = true;
    void fetchAuditLogsAcrossGroups(allGroupIds).then((list) => {
      if (active) {
        setEntries(list);
        setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [groupId, allGroupIds]);

  const formatTime = (val: AuditLogEntry['createdAt']) => {
    const ms = getTimestampMillis(val);
    if (!ms) return 'Just now';
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  };

  return (
    <div
      dir="ltr"
      lang="en"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#112426]/55 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[88dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#112426]">Owner Audit Log</h2>
              <p className="text-xs text-[#526669]">
                {groupName ? `Activity in ${groupName}` : 'Recent actions across all lab groups'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="min-h-[38px] min-w-[38px] rounded-lg text-[#526669] hover:bg-[#F4F7F7] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 pb-safe">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#526669]">
              <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
              Loading audit log...
            </div>
          ) : entries.length === 0 ? (
            <div className="py-12 text-center">
              <Shield className="w-8 h-8 text-[#9AAAB0] mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#112426]">No audit records yet</p>
              <p className="mt-1 text-xs text-[#6E8285]">
                Every result create, edit, delete, lock, and invite action will appear here.
              </p>
            </div>
          ) : (
            <div className="border border-[#E4EBEB] rounded-2xl divide-y divide-[#EEF3F3] overflow-hidden">
              {entries.map((entry) => (
                <div key={entry.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-[#E8F3F3] text-[#0B6A6C] text-[10px] font-bold uppercase">
                        {entry.action}
                      </span>
                      <span className="text-xs font-semibold text-[#112426]">
                        {entry.actorName}
                      </span>
                      <span className="text-[11px] text-[#6E8285] capitalize">
                        ({entry.actorRole})
                      </span>
                      {!groupId && entry.groupName && (
                        <span className="text-[11px] text-[#0B6A6C] font-medium">
                          · {entry.groupName}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[#526669] leading-relaxed">
                      {entry.summary}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-[#6E8285] whitespace-nowrap shrink-0">
                    {formatTime(entry.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
