export type AuctionStatus =
  | 'live'
  | 'bidding'
  | 'upcoming'
  | 'ended'
  | 'sold'
  | 'passed'
  | 'pending_payment'
  | 'pending_delivery'
  | 'draft'
  | 'disabled';

export interface NavItem {
  label: string;
  path: string;
  icon?: React.ComponentType<{ className?: string }>;
}

export interface TableColumn<T> {
  key: keyof T | string;
  title: string;
  width?: string;
  render?: (record: T, index: number) => React.ReactNode;
}
