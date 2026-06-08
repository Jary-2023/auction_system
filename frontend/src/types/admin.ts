export interface SellerApplicationRecord {
  id: number;
  username: string;
  displayName: string;
  sellerApplicationStatus: string;
  sellerApplicationPayload?: {
    companyName?: string;
    contactName?: string;
    contactPhone?: string;
    primaryCategory?: string;
    secondaryCategory?: string;
    review?: {
      decision?: string;
      comment?: string;
      reviewedAt?: string;
    };
  } | null;
}

export interface ContentReviewTask {
  id: number;
  entityType: string;
  entityId: string;
  reviewType: string;
  status: string;
  comment?: string | null;
  createdAt: string;
}

export interface AdminDashboardData {
  sellerApplications: SellerApplicationRecord[];
  contentTasks: ContentReviewTask[];
  withdrawRequests: Array<{
    id: number;
    amount: number;
    status: string;
    bankAccountName: string;
    bankAccountNo: string;
    createdAt: string;
    user?: {
      id: number;
      username: string;
      displayName: string;
    };
  }>;
  afterSaleRequests: Array<{
    id: number;
    orderId: number;
    buyerId: number;
    type: string;
    status: string;
    reason: string;
    createdAt: string;
  }>;
}
