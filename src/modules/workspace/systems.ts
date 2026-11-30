export type SystemStatus = 'live' | 'planned';

export type SystemId =
  | 'identity'
  | 'customers'
  | 'sales'
  | 'products'
  | 'inventory'
  | 'marketing'
  | 'people'
  | 'finance'
  | 'licensing'
  | 'support';

export interface KodernetSystem {
  id: SystemId;
  name: string;
  shortName: string;
  summary: string;
  purpose: string;
  status: SystemStatus;
  phase: string;
  ownerRoles: string[];
  connectsTo: SystemId[];
  safeguards: string[];
  route: string;
}

export const KODERNET_SYSTEMS: KodernetSystem[] = [
  {
    id: 'identity',
    name: 'Workforce & Access',
    shortName: 'Access',
    summary: 'Managed Google sign-in, employee roles and session control.',
    purpose:
      'Governs who can enter Kodernet One using managed @kodernet.com Google accounts, enforces role permissions and audits every access change.',
    status: 'live',
    phase: 'Active core',
    ownerRoles: ['administrator', 'management'],
    connectsTo: ['people', 'finance', 'licensing', 'support'],
    safeguards: [
      'Verified @kodernet.com employees join on first sign-in with no assigned roles.',
      'Role and access updates revoke active sessions immediately.',
      'All onboarding, role grants and sign-in denials write to the audit trail.',
    ],
    route: '/users',
  },
  {
    id: 'customers',
    name: 'CRM & Customers',
    shortName: 'Customers',
    summary: 'Customer records, contacts and account history.',
    purpose:
      'Maintains canonical Kodernet customer IDs across contacts, sales leads, confirmed orders, invoices and linked POS licenses/devices.',
    status: 'live',
    phase: 'Customer 360',
    ownerRoles: ['sales', 'support', 'management', 'administrator'],
    connectsTo: ['sales', 'licensing', 'support', 'finance'],
    safeguards: [
      'Separates prospect leads from established customer accounts.',
      'Links POS licenses and sales leads explicitly rather than matching by name.',
      'Tracks primary contacts, order/invoice totals and device status in one profile.',
    ],
    route: '/customers',
  },
  {
    id: 'sales',
    name: 'Sales Pipeline',
    shortName: 'Sales',
    summary: 'Leads, quotations and confirmed orders.',
    purpose:
      'Manages POS software, hardware and custom bundle deals from initial inquiry through quotation approval and order confirmation. Invoices, payment claims and stock reservations follow once Finance matching and Inventory are live.',
    status: 'live',
    phase: 'Leads to orders',
    ownerRoles: ['sales', 'management', 'administrator'],
    connectsTo: ['customers', 'products', 'inventory', 'finance', 'licensing'],
    safeguards: [
      'Copies accepted prices, discounts and terms onto each confirmed order.',
      'Routes large discounts to an independent approver and allows one order per quotation.',
      'Keeps pipeline estimates separate from confirmed orders, invoices and collected funds.',
    ],
    route: '/sales',
  },
  {
    id: 'products',
    name: 'Product Catalog',
    shortName: 'Products',
    summary: 'POS editions, hardware, services and bundles.',
    purpose:
      'Defines Kodernet POS software editions, hardware SKUs, installation services and fixed bundles with append-only price and cost history. Quotations pick catalogue products at their current list price; releases, suppliers and configurable bundles follow with Inventory.',
    status: 'live',
    phase: 'SKUs and price history',
    ownerRoles: ['product', 'sales', 'management', 'administrator'],
    connectsTo: ['sales', 'inventory', 'licensing'],
    safeguards: [
      'Preserves historical quote pricing: prices and costs are never edited, only superseded with a reason.',
      'Keeps cost visible to product managers only; Sales sees list prices.',
      'Locks catalogue lines on quotations to the current list price, so discounts go through approval.',
    ],
    route: '/products',
  },
  {
    id: 'inventory',
    name: 'Inventory & Stock',
    shortName: 'Inventory',
    summary: 'Stock, suppliers, purchasing and serial numbers.',
    purpose:
      'Tracks POS hardware stock movements, supplier purchase orders, serialized devices, order reservations and returns.',
    status: 'live',
    phase: 'Suppliers, POs, stock & reservations',
    ownerRoles: ['inventory', 'product', 'management', 'administrator'],
    connectsTo: ['products', 'sales', 'support'],
    safeguards: [
      'Reserves and allocates serialized hardware within transactions.',
      'Prevents negative stock balances and duplicate serial assignments.',
      'Links dispatched devices to customer installations and warranties.',
    ],
    route: '/inventory',
  },
  {
    id: 'marketing',
    name: 'Marketing & Growth',
    shortName: 'Marketing',
    summary: 'Campaigns, referrals and lead attribution.',
    purpose:
      'Tracks online and offline campaigns, UTM and referral/QR codes, content tasks, append-only manual spend entries and conversion ROI separated between measured revenue and pipeline estimates.',
    status: 'live',
    phase: 'Campaigns, attribution & ROI',
    ownerRoles: ['marketing', 'sales', 'management', 'administrator'],
    connectsTo: ['sales', 'customers', 'finance'],
    safeguards: [
      'Requires explicit campaign, UTM or referral attribution rather than guessing by name.',
      'Separates measured closed orders and collected cash from estimated lead pipeline value.',
      'Records campaign spend append-only so cost reversals preserve history.',
    ],
    route: '/marketing',
  },
  {
    id: 'people',
    name: 'People & HR',
    shortName: 'People',
    summary: 'Teams, goals, leave and reviews.',
    purpose:
      'Manages confidential staff HR profiles, departments, leave approvals, transparent goals, human work logs, quality-aware performance reviews, appeals and structured incentives.',
    status: 'live',
    phase: 'Profiles, goals, leave & reviews',
    ownerRoles: ['hr', 'management', 'administrator'],
    connectsTo: ['identity', 'sales', 'support'],
    safeguards: [
      'Isolates HR profiles, leave notes, reviews and incentives behind explicit HR permissions and sanitized audits.',
      'Enforces independent approval on leave, performance reviews, appeals and financial incentives.',
      'Uses transparent quality-aware review criteria rather than automated surveillance scores.',
    ],
    route: '/people',
  },
  {
    id: 'finance',
    name: 'Finance Management',
    shortName: 'Finance',
    summary: 'Receivables, payments and bank reconciliation.',
    purpose:
      'Records observed funds from bank, gateway and cash statements with review and exception handling, alongside sales invoices, payment claims and bank reconciliation.',
    status: 'live',
    phase: 'Statements and receivables',
    ownerRoles: ['finance', 'management', 'administrator'],
    connectsTo: ['sales', 'customers', 'marketing', 'licensing'],
    safeguards: [
      'Keeps observed statement funds separate from invoices, claims and verified collections.',
      'Stores exact NUMERIC amounts with explicit currency (LKR default) and never rounds input.',
      'Rejects repeated submissions and routes possible duplicates to an exception queue.',
    ],
    route: '/finance',
  },
  {
    id: 'licensing',
    name: 'Licensing & Devices',
    shortName: 'Licensing',
    summary: 'POS licenses, devices and activation status.',
    purpose:
      'Operates native POS key issuance, activation, installment entitlements, heartbeat telemetry and remote device commands inside Kodernet One.',
    status: 'live',
    phase: 'Active core',
    ownerRoles: ['support', 'sales', 'finance', 'management', 'administrator'],
    connectsTo: ['customers', 'sales', 'support', 'finance'],
    safeguards: [
      'Preserves backward-compatible POS endpoints without splitting tenant shop databases.',
      'Masks activation keys in SSR props and audits every reveal, extension and command.',
      'Separates operational installment extensions from verified monetary finance entries.',
    ],
    route: '/licensing',
  },
  {
    id: 'support',
    name: 'Support & Field Ops',
    shortName: 'Support',
    summary: 'Tickets, installations and warranty work.',
    purpose:
      'Coordinates customer onboarding, hardware installations, warranty tracking, service handovers and device diagnostics.',
    status: 'live',
    phase: 'Tickets, installations and warranties',
    ownerRoles: ['support', 'inventory', 'management', 'administrator'],
    connectsTo: ['customers', 'licensing', 'inventory'],
    safeguards: [
      'Links installation handovers and warranty records explicitly to registered PosInstallation terminals.',
      'Enforces ticket resolution notes, SLA tracking, and validated status transitions.',
      'Restricts POS device telemetry fields strictly to diagnostic need and masks activation keys.',
    ],
    route: '/support',
  },
];

export function hasSystemRoleAccess(
  system: KodernetSystem,
  employeeRoles: string[],
  employeePermissions: string[],
) {
  if (
    system.id === 'identity' &&
    (employeePermissions.includes('users.read') ||
      employeePermissions.includes('roles.read'))
  ) {
    return true;
  }
  if (system.id === 'finance' && employeePermissions.includes('finance.read')) {
    return true;
  }
  if (system.id === 'sales' && employeePermissions.includes('sales.read')) {
    return true;
  }
  if (system.id === 'products' && employeePermissions.includes('products.read')) {
    return true;
  }
  if (system.id === 'customers' && employeePermissions.includes('customers.read')) {
    return true;
  }
  if (system.id === 'support' && employeePermissions.includes('support.read')) {
    return true;
  }
  if (system.id === 'inventory' && employeePermissions.includes('inventory.read')) {
    return true;
  }
  if (
    system.id === 'licensing' &&
    employeePermissions.includes('licensing.read')
  ) {
    return true;
  }
  if (system.id === 'marketing') {
    return employeePermissions.includes('marketing.read');
  }
  if (system.id === 'people') {
    return employeePermissions.includes('people.read');
  }
  return system.ownerRoles.some((role) => employeeRoles.includes(role));
}
