import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CheckCircle2, Loader2, MessageSquare, Send, X } from 'lucide-react';
import type { ChangeRequest, PublicProfile } from '../types';
import {
  createChangeRequest,
  resolveChangeRequest,
  subscribeAllChangeRequests,
  subscribeMyChangeRequests,
} from '../services/collabService';
import { extractFriendlyErrorMessage } from '../lib/firebase';
import { getTimestampMillis } from '../lib/utils';

interface ChangeRequestsModalProps {
  user: User;
  isOwner: boolean;
  groupId?: string;
  groupName?: string;
  profile?: PublicProfile | null;
  onClose: () => void;
}

export function ChangeRequestsModal({
  user,
  isOwner,
  groupId,
  groupName,
  profile,
  onClose,
}: ChangeRequestsModalProps) {
  const [items, setItems] = useState<ChangeRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sentNote, setSentNote] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = isOwner
      ? subscribeAllChangeRequests(
          (list) => {
            setItems(list);
            setLoading(false);
          },
          () => setLoading(false)
        )
      : subscribeMyChangeRequests(user.uid, (list) => {
          setItems(list);
          setLoading(false);
        });
    return unsub;
  }, [isOwner, user.uid]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupId || !groupName) return;
    setSending(true);
    setError(null);
    setSentNote(null);
    try {
      await createChangeRequest(user, groupId, groupName, profile || null, message);
      setMessage('');
      setSentNote('Your request has been sent to the LabPass owner.');
      setTimeout(() => setSentNote(null), 3000);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not send request to owner.'));
    } finally {
      setSending(false);
    }
  };

  const handleResolve = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await resolveChangeRequest(id);
    } catch (err) {
      setError(extractFriendlyErrorMessage(err, 'Could not update request.'));
    } finally {
      setBusyId(null);
    }
  };

  const formatTime = (val: ChangeRequest['createdAt']) => {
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
        className="w-full sm:max-w-lg max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl border border-[#DDE5E5] shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#E9EFEF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E8F3F3] text-[#0B6A6C] flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#112426]">
                {isOwner ? 'Admin Change Requests' : 'Message the Owner'}
              </h2>
              <p className="text-xs text-[#526669]">
                {isOwner
                  ? 'Requests from co-admins asking for updates or edits'
                  : 'Ask the owner to adjust group settings, members, or permissions'}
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

        <div className="flex-1 overflow-y-auto p-5 pb-safe space-y-4">
          {!isOwner && groupId && groupName && (
            <form onSubmit={(e) => void handleSend(e)} className="space-y-3 bg-[#F8FAFA] border border-[#E4EBEB] rounded-2xl p-4">
              <label htmlFor="req-msg" className="block text-xs font-semibold text-[#112426]">
                Request for <span className="text-[#0B6A6C]">{groupName}</span>
              </label>
              <textarea
                id="req-msg"
                rows={3}
                required
                maxLength={1000}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Describe what you need changed or approved..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DDE5E5] bg-white text-sm text-[#112426] focus:outline-none focus:ring-2 focus:ring-[#0B6A6C]/25 focus:border-[#0B6A6C] resize-none"
              />
              {sentNote && (
                <p className="text-xs font-medium text-[#0D7A56]">{sentNote}</p>
              )}
              <button
                type="submit"
                disabled={sending || message.trim().length < 3}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#0B6A6C] text-white text-xs font-semibold hover:bg-[#085456] disabled:opacity-55 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                Send Request to Owner
              </button>
            </form>
          )}

          {error && (
            <p className="text-xs text-[#B91C1C] bg-[#FDECEC] p-3 rounded-xl" role="alert">
              {error}
            </p>
          )}

          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-[#6E8285]">
              {isOwner ? 'Incoming requests' : 'Your sent requests'}
            </h3>
            {loading ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#526669]">
                <Loader2 className="w-4 h-4 animate-spin text-[#0B6A6C]" />
                Loading...
              </div>
            ) : items.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6E8285] bg-[#F8FAFA] rounded-2xl border border-[#E4EBEB]">
                {isOwner ? 'No admin requests yet.' : 'You have not sent any requests yet.'}
              </div>
            ) : (
              items.map((req) => (
                <div
                  key={req.id}
                  className={`p-4 rounded-2xl border ${
                    req.status === 'OPEN'
                      ? 'bg-white border-[#DDE5E5]'
                      : 'bg-[#F8FAFA] border-[#E9EFEF] opacity-80'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#112426]">
                        {req.requesterName}
                        {req.requesterUsername ? ` (@${req.requesterUsername})` : ''}
                      </p>
                      <p className="text-[11px] text-[#6E8285]">
                        {req.groupName}
                        {req.requesterJobTitle ? ` · ${req.requesterJobTitle}` : ''}
                        {' · '}
                        {formatTime(req.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        req.status === 'OPEN'
                          ? 'bg-[#FEF5E7] text-[#B45309]'
                          : 'bg-[#ECF7F2] text-[#0D7A56]'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#112426] leading-relaxed whitespace-pre-line">
                    {req.message}
                  </p>
                  {isOwner && req.status === 'OPEN' && (
                    <button
                      type="button"
                      disabled={busyId === req.id}
                      onClick={() => void handleResolve(req.id)}
                      className="mt-3 min-h-[36px] px-3.5 rounded-lg bg-[#E8F3F3] text-[#0B6A6C] text-xs font-semibold hover:bg-[#d7ebeb] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {busyId === req.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Mark Resolved
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
