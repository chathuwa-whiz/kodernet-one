import 'server-only';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { db } from '@/prisma/db';
import { cookieName } from './google';
import { principal } from './store';
import type { Permission } from './policy';

export async function sessionToken() {
  await connection();
  return (await cookies()).get(cookieName('session'))?.value;
}
export const currentEmployee = cache(async () =>
  principal(db, await sessionToken()),
);
export async function requireEmployee(permission?: Permission) {
  const employee = await currentEmployee();
  if (!employee) redirect('/sign-in');
  if (permission && !employee.permissions.includes(permission))
    redirect('/access-denied');
  return employee;
}
