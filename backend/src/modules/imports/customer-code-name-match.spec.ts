import { matchCustomerCodeName } from './customer-code-name-match';

describe('matchCustomerCodeName', () => {
  it('recognizes an old code used as the customer name', () => {
    expect(matchCustomerCodeName({ code: 'HANDE2701', displayName: 'HANDE2701' }, 'Võ Huy Hoàng'))
      .toBe('PLACEHOLDER');
    expect(matchCustomerCodeName({ code: 'HANDE2701', displayName: 'Khách hàng HANDE2701' }, 'Võ Huy Hoàng'))
      .toBe('PLACEHOLDER');
  });

  it('matches normalized names and preserves a different real customer', () => {
    expect(matchCustomerCodeName({ code: 'KH1', displayName: 'Võ Huy Hoàng' }, 'vo huy hoang'))
      .toBe('MATCH');
    expect(matchCustomerCodeName({ code: 'KH1', displayName: 'Nguyễn Văn A' }, 'Võ Huy Hoàng'))
      .toBe('CONFLICT');
  });
});
