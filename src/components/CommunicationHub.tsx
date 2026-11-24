import React, { useMemo, useState } from 'react';
import { Bell, Check, Megaphone, Send, X } from 'lucide-react';
import type { AcademicWing, Announcement, Message, SchoolDataset, UserRole } from '../types/school';

interface CommunicationHubProps {
  dataset: SchoolDataset;
  activeRole: UserRole;
  userName: string;
  userEmail: string;
  preselectedStudentId?: string;
  onSendMessage: (msg: Omit<Message, 'adminUid' | 'senderUid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onMarkRead: (messageId: string) => Promise<void>;
  onCreateAnnouncement: (ann: Omit<Announcement, 'adminUid' | 'authorUid' | 'createdAt' | 'updatedAt'>) => Promise<void>;
}

export const CommunicationHub: React.FC<CommunicationHubProps> = ({
  dataset,
  activeRole,
  userName,
  userEmail,
  preselectedStudentId,
  onSendMessage,
  onMarkRead,
  onCreateAnnouncement,
}) => {
  const [wingFilter, setWingFilter] = useState<'All' | 'All Campus' | AcademicWing>('All');
  const [studentId, setStudentId] = useState<string>(
    preselectedStudentId || dataset.students[0]?.id || ''
  );
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);

  const [showAnnModal, setShowAnnModal] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annWing, setAnnWing] = useState<'All Campus' | AcademicWing>('All Campus');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important'>('normal');
  const [annBody, setAnnBody] = useState('');

  const filteredAnnouncements = useMemo(() => {
    return dataset.announcements.filter(
      (a) => wingFilter === 'All' || a.wing === wingFilter
    );
  }, [dataset.announcements, wingFilter]);

  const sortedMessages = useMemo(() => {
    return [...dataset.messages].sort((a, b) => b.id.localeCompare(a.id));
  }, [dataset.messages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId || !subject.trim() || !body.trim()) return;
    const stu = dataset.students.find((s) => s.id === studentId);
    setSending(true);
    try {
      await onSendMessage({
        id: `msg-${Date.now()}`,
        senderName: userName || 'SES Faculty',
        senderRole: activeRole,
        recipientEmail: activeRole === 'parent' ? 'skylineeducation.ajk@gmail.com' : (stu?.parentEmail || userEmail),
        studentId,
        studentName: stu?.fullName ?? 'Student',
        subject: subject.trim(),
        body: body.trim(),
        read: false,
      });
      setSubject('');
      setBody('');
    } finally {
      setSending(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    await onCreateAnnouncement({
      id: `ann-${Date.now()}`,
      authorName: userName || 'SES Administration',
      wing: annWing,
      title: annTitle.trim(),
      body: annBody.trim(),
      priority: annPriority,
      audienceEmails: Array.from(new Set(dataset.students.map((s) => s.parentEmail))),
    });
    setAnnTitle('');
    setAnnBody('');
    setShowAnnModal(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1930] tracking-tight">
            Parent-Teacher Communication Hub
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Campus announcements and direct parent-teacher messaging threads
          </p>
        </div>

        {(activeRole === 'admin' || activeRole === 'teacher') && (
          <button
            onClick={() => setShowAnnModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
          >
            <Megaphone className="w-4 h-4 text-amber-400" />
            Post Campus Notice
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Direct Messaging */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-5">
            <h2 className="text-base font-bold text-[#0B1930] mb-3">Send Direct Message</h2>
            <form onSubmit={handleSend} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Regarding Student</label>
                  <select
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    {dataset.students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.gradeLevel}) — {s.parentName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                  <input
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g. Term 1 Progress Check-in"
                    className="w-full min-h-[42px] px-3 py-2 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Message</label>
                <textarea
                  required
                  rows={3}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Write an update regarding attendance, assessment preparation, or parent meeting..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sending}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  {sending ? 'Sending...' : 'Send Message'}
                </button>
              </div>
            </form>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-[#0B1930]">Conversation Feed</h2>
              <span className="text-xs font-mono-tabular text-slate-500">
                {sortedMessages.filter((m) => !m.read).length} unread
              </span>
            </div>
            <div className="divide-y divide-slate-100">
              {sortedMessages.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  No direct messages yet. Start a conversation above.
                </div>
              ) : (
                sortedMessages.map((msg) => (
                  <div key={msg.id} className="p-4 space-y-2 hover:bg-slate-50/70 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-[#0B1930]">{msg.subject}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          From {msg.senderName} ({msg.senderRole}) · Student: {msg.studentName ?? msg.studentId}
                        </div>
                      </div>
                      {!msg.read ? (
                        <button
                          onClick={() => onMarkRead(msg.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 shrink-0"
                        >
                          <Check className="w-3 h-3" />
                          Mark Read
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400 shrink-0">Read</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{msg.body}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Campus Announcements */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#0B1930] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-amber-600" />
                  SES Notice Board
                </h2>
              </div>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                {(['All', 'All Campus', 'Junior Wing (OUP)', 'Senior Wing (FBISE)'] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => setWingFilter(w)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                      wingFilter === w ? 'bg-[#0B1930] text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {w === 'All' ? 'All' : w === 'All Campus' ? 'Campus-Wide' : w === 'Junior Wing (OUP)' ? 'Junior' : 'Senior'}
                  </button>
                ))}
              </div>
            </div>

            <div className="divide-y divide-slate-100">
              {filteredAnnouncements.map((ann) => (
                <div key={ann.id} className="p-4 space-y-1.5">
                  <div className="text-xs text-slate-500 flex items-center justify-between gap-2">
                    <span>{ann.wing}</span>
                    {ann.priority === 'important' && (
                      <span className="font-semibold text-amber-700">Important Notice</span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-[#0B1930]">{ann.title}</h3>
                  <p className="text-xs text-slate-700 leading-relaxed">{ann.body}</p>
                  <div className="text-[11px] text-slate-500 pt-1">Posted by {ann.authorName}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Post Announcement Modal */}
      {showAnnModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#0B1930]">Publish SES Notice</h3>
              <button onClick={() => setShowAnnModal(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handlePublishAnnouncement} className="space-y-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Notice Title</label>
                <input
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="e.g. Winter Uniform & Assembly Timing Update"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Target Wing</label>
                  <select
                    value={annWing}
                    onChange={(e) => setAnnWing(e.target.value as 'All Campus' | AcademicWing)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="All Campus">All Campus</option>
                    <option value="Junior Wing (OUP)">Junior Wing (OUP)</option>
                    <option value="Senior Wing (FBISE)">Senior Wing (FBISE)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Priority</label>
                  <select
                    value={annPriority}
                    onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important')}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs"
                  >
                    <option value="normal">Standard Notice</option>
                    <option value="important">Important Notice</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
                <textarea
                  required
                  rows={4}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAnnModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0B1930] text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Publish Notice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
