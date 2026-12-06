'use client';
// Single entry point for all data. Pages never import a source directly.
// NEXT_PUBLIC_DATA_SOURCE is inlined at build time, so the pick is a constant and hook order is stable.
import { mockSource } from './mock';
import { supabaseSource } from './supabase';
import type { DataSource, DataSourceName } from './types';

export const DATA_SOURCE: DataSourceName = process.env.NEXT_PUBLIC_DATA_SOURCE === 'supabase' ? 'supabase' : 'mock';

const source: DataSource = DATA_SOURCE === 'supabase' ? supabaseSource : mockSource;

export const useBoard = source.useBoard;
export const useConnection = source.useConnection;
export const useMe = source.useMe;
export const useFinalAwards = source.useFinalAwards;
export type { BoardQuery, BoardResult, Me } from './types';
