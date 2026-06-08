export interface AccountProfile {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string;
  phone: string;
  role: 'user' | 'merchant_admin' | 'platform_admin';
  accountStatus: string;
  bidDepositBalance: number;
  bidDepositFrozenAmount?: number;
  sellerDepositPaid: boolean;
  sellerDepositAmount: number;
  sellerDepositRequiredAmount?: number;
  sellerDepositShortfallAmount?: number;
  sellerDepositQualified?: boolean;
  sellerApplicationStatus: string;
  sellerApplicationPayload?: {
    merchantType?: string;
    companyName?: string;
    primaryCategory?: string;
    secondaryCategory?: string;
    contactName?: string;
    contactPhone?: string;
    licenseNumber?: string;
    notes?: string;
    quote?: SellerQuote;
  } | null;
  sellerApplicationQuote?: SellerQuote | null;
  sellerRuleSummary?: {
    baseConditions: string[];
    specialEnterpriseDeposits: Array<{
      merchantType: string;
      depositAmount: number;
      serviceRateNote: string;
    }>;
    bidDepositDefault: number;
  };
  merchantProfile?: {
    id: number;
    storeName: string;
    avatarUrl?: string;
    companyName: string;
    contactName: string;
    contactPhone: string;
    licenseNumber: string;
    reviewStatus: string;
  } | null;
}

export interface SellerQuote {
  merchantType: string;
  primaryCategory: string;
  secondaryCategory: string;
  depositAmount: number;
  serviceRate: number;
  serviceRateNote?: string;
  matchedBy?: string;
}

export interface SellerRules {
  baseConditions: string[];
  bidDepositDefault: number;
  primaryCategories?: Array<{
    primaryCategory: string;
    entries: Array<{
      secondaryCategory: string;
      depositAmount: number;
      serviceRate: number;
      serviceRateNote?: string;
    }>;
  }>;
  specialMerchantTypes?: Array<{
    merchantType: string;
    depositAmount: number;
    serviceRateNote: string;
  }>;
}

export interface SessionUser {
  id: number;
  username: string;
  role: 'user' | 'merchant_admin' | 'platform_admin';
}

export interface SessionPayload {
  token: string;
  user: SessionUser;
  account: AccountProfile;
}

export interface DepositLedgerEntry {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  note: string;
  orderId?: string;
  createdAt: string;
}
