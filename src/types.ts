export type ItemStatus = 'pending' | 'need' | 'skip' | 'unsure';

export interface ItemComment {
  id: string;
  author: string;
  text: string;
  createdAt: number;
}

export interface SortItem {
  id: string;
  name: string;
  author: string;
  img: string;
  status: ItemStatus;
  comment: string;
  comments: ItemComment[];
  createdAt: number;
  updatedAt: number;
}

export type SyncState = 'connecting' | 'synced' | 'local';
