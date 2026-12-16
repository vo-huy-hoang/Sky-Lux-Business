import {
  evaluateIdentityConflict,
  normalizeCustomerPhone,
  normalizeCustomerEmail,
  normalizeCustomerName,
} from '../customer-contact-policy';

export {
  normalizeCustomerPhone,
  normalizeCustomerEmail,
  normalizeCustomerName,
};

export interface CustomerIdentity {
  id: string;
  displayName?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface ReturningCustomerQuery {
  name?: string | null;
  phone?: string | null;
  email?: string | null;
}

/**
 * Returns true when the query has a non-empty customer name and at least one
 * contact identifier (phone or email) to match against existing customers.
 */
export function hasReturningCustomerLookupKey(
  query: ReturningCustomerQuery,
): boolean {
  return Boolean(
    normalizeCustomerName(query.name) &&
    (normalizeCustomerPhone(query.phone) ||
      normalizeCustomerEmail(query.email)),
  );
}

/**
 * Finds the first candidate whose normalized name matches `query.name` AND
 * whose normalized phone or email matches (checking phone matches before
 * email matches, preserving candidate order).
 */
export function findMatchingReturningCustomer(
  candidates: readonly CustomerIdentity[],
  query: ReturningCustomerQuery,
): CustomerIdentity | undefined {
  return new CustomerIdentityIndex([...candidates]).findReturningCustomer(
    query,
  );
}

/**
 * CustomerIdentityIndex: Multi-Key In-Memory Hash Map index
 * Tra cứu O(1) theo số điện thoại và email cho quá trình Import Excel hàng loạt.
 * Giảm độ phức tạp từ O(N * M) xuống O(N + M).
 */
export class CustomerIdentityIndex {
  private phoneMap = new Map<string, CustomerIdentity[]>();
  private emailMap = new Map<string, CustomerIdentity[]>();
  private exactPairSet = new Set<string>();
  private candidateById = new Map<string, CustomerIdentity>();

  constructor(initialCandidates: CustomerIdentity[] = []) {
    for (const candidate of initialCandidates) {
      this.addCandidate(candidate);
    }
  }

  /**
   * Thêm một danh tính khách hàng vào bảng băm trong O(1).
   */
  addCandidate(candidate: CustomerIdentity): void {
    if (!candidate || !candidate.id) return;

    this.candidateById.set(candidate.id, candidate);

    const normPhone = normalizeCustomerPhone(candidate.phone);
    if (normPhone) {
      let list = this.phoneMap.get(normPhone);
      if (!list) {
        list = [];
        this.phoneMap.set(normPhone, list);
      }
      list.push(candidate);
    }

    const normEmail = normalizeCustomerEmail(candidate.email);
    if (normEmail) {
      let list = this.emailMap.get(normEmail);
      if (!list) {
        list = [];
        this.emailMap.set(normEmail, list);
      }
      list.push(candidate);
    }

    if (normPhone && normEmail) {
      this.exactPairSet.add(`${normPhone}:::${normEmail}`);
    }
  }

  /**
   * Kiểm tra cặp (phone, email) đã tồn tại chính xác trong O(1).
   */
  hasExactIdentity(phone?: string | null, email?: string | null): boolean {
    const np = normalizeCustomerPhone(phone);
    const ne = normalizeCustomerEmail(email);
    if (!np || !ne) return false;
    return this.exactPairSet.has(`${np}:::${ne}`);
  }

  /**
   * Tra cứu danh sách khách hàng có cùng số điện thoại trong O(1).
   */
  getPhoneMatches(phone?: string | null): CustomerIdentity[] {
    const np = normalizeCustomerPhone(phone);
    return np ? this.phoneMap.get(np) || [] : [];
  }

  /**
   * Tra cứu danh sách khách hàng có cùng email trong O(1).
   */
  getEmailMatches(email?: string | null): CustomerIdentity[] {
    const ne = normalizeCustomerEmail(email);
    return ne ? this.emailMap.get(ne) || [] : [];
  }

  /**
   * Finds a returning customer whose normalized name matches `query.name` AND
   * whose normalized phone or email matches (checking phone matches before
   * email matches in candidate order).
   */
  findReturningCustomer(
    query: ReturningCustomerQuery,
  ): CustomerIdentity | undefined {
    const normName = normalizeCustomerName(query.name);
    if (!normName) return undefined;

    const phoneMatch = this.getPhoneMatches(query.phone).find(
      (candidate) => normalizeCustomerName(candidate.displayName) === normName,
    );
    if (phoneMatch) return phoneMatch;

    return this.getEmailMatches(query.email).find(
      (candidate) => normalizeCustomerName(candidate.displayName) === normName,
    );
  }

  /**
   * Kiểm tra xung đột định danh khách hàng trong O(1) thay vì O(M),
   * ủy quyền toàn bộ logic phân loại xung đột về shared CustomerContactPolicy.
   */
  checkConflict(phone: string, email: string, name: string): string | null {
    return (
      evaluateIdentityConflict({
        phoneMatches: this.getPhoneMatches(phone),
        emailMatches: this.getEmailMatches(email),
        phone,
        email,
        customerName: name,
      })?.message ?? null
    );
  }
}
