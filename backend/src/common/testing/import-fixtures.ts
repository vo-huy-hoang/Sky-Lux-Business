/** Complete fields unrelated to the behavior under test. Explicit blanks are preserved. */
export function validImportFixture<T extends Record<string, any>>(
  raw: T,
): T & Record<string, any> {
  const result: Record<string, any> = { ...raw };
  const defaults: [string[], string, string][] = [
    [['Tên khách hàng', 'customerName'], 'Tên khách hàng', 'Khách kiểm thử'],
    [['Số điện thoại', 'Số ĐT', 'phone'], 'Số điện thoại', '0912345678'],
    [['Email', 'email'], 'Email', 'customer@example.com'],
    [
      [
        '__marketTypeName',
        'Loại hình',
        'LOẠI HÌNH',
        'marketTypeName',
        'marketType',
      ],
      'Loại hình',
      'INBOUND',
    ],
  ];
  for (const [aliases, key, value] of defaults) {
    if (!aliases.some((alias) => result[alias] !== undefined))
      result[key] = value;
  }
  return result as T & Record<string, any>;
}

/** Supply the importing account and an empty code index to the real allocator. */
export function importCodeManagerFixture() {
  return {
    findOne: (_entity: unknown, options: { where: { id: string } }) =>
      Promise.resolve({
        id: options.where.id,
        fullName: 'Nguyễn Thu Hà',
      }),
    query: () => Promise.resolve([]),
  };
}
