import 'server-only';
import { notFound } from 'next/navigation';
import { InputError } from '@/modules/identity/policy';

/**
 * Sales loaders report a missing or unusable record as an InputError ("Lead not found.").
 * Pages turn that into a 404 and let every other failure (including access) propagate.
 */
export async function orNotFound<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (error instanceof InputError) notFound();
    throw error;
  }
}
