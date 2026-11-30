export const issuer = 'https://accounts.google.com';
export const sessionSeconds = 8 * 60 * 60;
export const attemptSeconds = 10 * 60;
export const permissions = [
  'users.read',
  'users.approve',
  'users.suspend',
  'roles.read',
  'roles.assign',
  'roles.manage',
  'licensing.read',
  'licensing.manage',
  'devices.command',
  'finance.read',
  'finance.manage',
  'finance.import',
  'finance.review',
  'sales.read',
  'sales.manage',
  'sales.approve',
  'customers.read',
  'customers.manage',
  'products.read',
  'products.manage',
  'inventory.read',
  'inventory.manage',
  'support.read',
  'support.manage',
  'marketing.read',
  'marketing.manage',
  'people.read',
  'people.manage',
  'people.approve',
] as const;
export type Permission = (typeof permissions)[number];
export const initialRoles = {
  administrator: 'Administrator',
  management: 'Management',
  sales: 'Sales',
  marketing: 'Marketing',
  finance: 'Finance',
  product: 'Product',
  inventory: 'Inventory',
  hr: 'HR',
  support: 'Support',
};
export class AccessError extends Error {}
export class InputError extends Error {}

export function field(value: unknown, label: string, max = 120) {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.trim().length > max ||
    /[\u0000-\u001f\u007f]/.test(value)
  ) {
    throw new InputError('Enter a valid ' + label + '.');
  }
  return value.trim();
}
export function emailAddress(value: unknown) {
  const email = field(value, 'company email', 254).toLowerCase();
  if (!/^[^\s@]+@kodernet\.com$/.test(email))
    throw new InputError('Use a kodernet.com email address.');
  return email;
}
export function subjectId(value: unknown) {
  const subject = field(value, 'Google subject', 255);
  if (!/^[\x21-\x7e]+$/.test(subject))
    throw new InputError('Invalid Google subject.');
  return subject;
}
export function userId(value: unknown) {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647)
    throw new InputError('Invalid user ID.');
  return id;
}
export function verifiedSubject(claims: Record<string, unknown> | undefined) {
  if (
    !claims ||
    claims.iss !== issuer ||
    claims.email_verified !== true ||
    claims.hd !== 'kodernet.com'
  ) {
    throw new AccessError('Google identity rejected.');
  }
  emailAddress(claims.email);
  return subjectId(claims.sub);
}
