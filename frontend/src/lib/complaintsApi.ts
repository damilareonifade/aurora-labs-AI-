import { request } from './api';

export type ComplaintStatus = 'open' | 'in_progress' | 'resolved';

export interface Complaint {
  id: string;
  reference: string;
  category: string;
  question: string;
  transactionReference: string;
  status: ComplaintStatus;
  createdAt: string;
  updatedAt: string;
  latestNote: string | null;
}

export interface ComplaintDetail extends Complaint {
  updates: { id: number; status: ComplaintStatus; note: string; createdAt: string }[];
  conversation: { id: number; role: 'user' | 'assistant'; content: string; createdAt: string }[];
}

export const listComplaints = () => request<Complaint[]>('/complaints');
export const getComplaint = (id: string) => request<ComplaintDetail>(`/complaints/${id}`);
