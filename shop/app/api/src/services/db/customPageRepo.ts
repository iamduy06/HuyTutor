import { randomUUID } from 'crypto';
import { supabaseAdmin, isSupabaseConfigured } from '../../config/supabase';
import {
  RESERVED_PAGE_SLUGS,
  isValidPageSlug,
  normalizeBlocks,
  normalizePageSlug,
} from '../customPageMigrationService';
import { localStore } from './localStore';
import { catalogRepo } from './catalogRepo';
import {
  CustomPageValidationError,
  type CustomPageBlock,
  type CustomPageRecord,
} from '../../types/dbTypes';

export const customPageRepo = {
  async ensureCustomPagesMigrated(): Promise<{ migrated: boolean; migratedSlugs: string[] }> {
    return localStore.ensureCustomPagesMigrated();
  },

  async getCustomPages(options?: { includeInactive?: boolean }): Promise<CustomPageRecord[]> {
    await localStore.ensureCustomPagesMigrated();

    let allPages: CustomPageRecord[] = [];
    if (isSupabaseConfigured && supabaseAdmin) {
      let loadedFromTable = false;
      if (localStore.shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .select('*')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true });
        if (!error && Array.isArray(data)) {
          allPages = data.map((row, idx) => localStore.mapCustomPageRow(row, idx));
          loadedFromTable = true;
        } else if (error && !localStore.handleCustomPagesTableError(error)) {
          throw error;
        }
      }
      if (!loadedFromTable) {
        allPages = await localStore.readSupabaseFallbackCustomPages();
      }
    } else {
      const db = localStore.loadLocalDb();
      allPages = (db.custom_pages || []).map((p, idx) => localStore.mapCustomPageRow(p, idx));
    }

    const sorted = localStore.sortCustomPages(allPages);
    if (options?.includeInactive) {
      return sorted;
    }
    return sorted.filter((p) => p.is_active !== false);
  },

  async getCustomPageBySlug(
    slug: string,
    options?: { includeInactive?: boolean }
  ): Promise<CustomPageRecord | null> {
    const cleanSlug = normalizePageSlug(slug);
    if (!cleanSlug) return null;
    const pages = await customPageRepo.getCustomPages(options);
    return (
      pages.find(
        (p) =>
          p.slug === cleanSlug ||
          (Array.isArray(p.aliases) &&
            p.aliases.some((a) => normalizePageSlug(a) === cleanSlug))
      ) || null
    );
  },

  async getCustomPageById(id: string): Promise<CustomPageRecord | null> {
    const cleanId = String(id || '').trim();
    if (!cleanId) return null;
    const pages = await customPageRepo.getCustomPages({ includeInactive: true });
    return pages.find((p) => p.id === cleanId) || null;
  },

  async validateCustomPageInput(
    payload: {
      title?: unknown;
      slug?: unknown;
      aliases?: unknown;
      blocks?: unknown;
    },
    options?: { excludeId?: string; isUpdate?: boolean }
  ): Promise<{
    title?: string;
    slug?: string;
    aliases?: string[];
    blocks?: CustomPageBlock[];
  }> {
    const result: {
      title?: string;
      slug?: string;
      aliases?: string[];
      blocks?: CustomPageBlock[];
    } = {};

    if (!options?.isUpdate || payload.title !== undefined) {
      const cleanTitle = typeof payload.title === 'string' ? payload.title.trim() : '';
      if (!cleanTitle) {
        throw new CustomPageValidationError('Tiêu đề trang không được để trống.', 400);
      }
      result.title = cleanTitle;
    }

    if (payload.blocks !== undefined) {
      if (!Array.isArray(payload.blocks)) {
        throw new CustomPageValidationError('Danh sách khối (blocks) phải là một mảng hợp lệ.', 400);
      }
      result.blocks = normalizeBlocks(payload.blocks);
    }

    const existingPages = await customPageRepo.getCustomPages({ includeInactive: true });
    const categories = await catalogRepo.getCategories({ includeInactive: true });
    const reservedSet = new Set<string>(RESERVED_PAGE_SLUGS);
    for (const c of categories) {
      const cSlug = normalizePageSlug(c.slug);
      if (cSlug) reservedSet.add(cSlug);
    }

    if (!options?.isUpdate || payload.slug !== undefined) {
      const rawSlug =
        typeof payload.slug === 'string'
          ? payload.slug
              .trim()
              .toLowerCase()
              .replace(/^\/+|\/+$/g, '')
          : '';
      if (!isValidPageSlug(rawSlug)) {
        throw new CustomPageValidationError(
          'Slug không hợp lệ. Chỉ cho phép chữ thường không dấu (a-z), chữ số (0-9) và dấu gạch ngang (-).',
          400
        );
      }
      if (reservedSet.has(rawSlug)) {
        throw new CustomPageValidationError(
          `Slug "/${rawSlug}" là đường dẫn hệ thống hoặc danh mục cố định, không thể sử dụng.`,
          400
        );
      }
      const conflictPage = existingPages.find(
        (p) =>
          p.id !== options?.excludeId &&
          (p.slug === rawSlug || (p.aliases || []).includes(rawSlug))
      );
      if (conflictPage) {
        throw new CustomPageValidationError(
          `Slug "/${rawSlug}" đã được sử dụng bởi trang "${conflictPage.title}".`,
          409
        );
      }
      result.slug = rawSlug;
    }

    if (payload.aliases !== undefined) {
      const rawList = Array.isArray(payload.aliases)
        ? payload.aliases
        : typeof payload.aliases === 'string'
          ? payload.aliases.split(',')
          : null;
      if (rawList === null) {
        throw new CustomPageValidationError('Danh sách aliases phải là mảng chuỗi hợp lệ.', 400);
      }
      const primarySlug =
        result.slug ||
        existingPages.find((p) => p.id === options?.excludeId)?.slug ||
        '';
      const cleanedAliases: string[] = [];
      const seenAliases = new Set<string>();
      for (const rawItem of rawList) {
        if (rawItem === null || rawItem === undefined) continue;
        if (typeof rawItem !== 'string') {
          throw new CustomPageValidationError(
            'Mỗi slug phụ trong danh sách aliases phải là chuỗi ký tự hợp lệ.',
            400
          );
        }
        if (!rawItem.trim()) continue;
        const cleanItem = rawItem
          .trim()
          .toLowerCase()
          .replace(/^\/+|\/+$/g, '');
        if (!isValidPageSlug(cleanItem)) {
          throw new CustomPageValidationError(
            `Slug phụ "${cleanItem}" không hợp lệ. Chỉ cho phép a-z, 0-9 và dấu gạch ngang (-).`,
            400
          );
        }
        if (reservedSet.has(cleanItem)) {
          throw new CustomPageValidationError(
            `Slug phụ "/${cleanItem}" trùng với đường dẫn hệ thống cố định.`,
            400
          );
        }
        if (cleanItem === primarySlug || seenAliases.has(cleanItem)) continue;
        const conflictPage = existingPages.find(
          (p) =>
            p.id !== options?.excludeId &&
            (p.slug === cleanItem || (p.aliases || []).includes(cleanItem))
        );
        if (conflictPage) {
          throw new CustomPageValidationError(
            `Slug phụ "/${cleanItem}" đã được sử dụng bởi trang "${conflictPage.title}".`,
            409
          );
        }
        seenAliases.add(cleanItem);
        cleanedAliases.push(cleanItem);
      }
      result.aliases = cleanedAliases;
    }

    return result;
  },

  async createCustomPage(payload: Partial<CustomPageRecord>): Promise<CustomPageRecord> {
    const validated = await customPageRepo.validateCustomPageInput(payload, { isUpdate: false });
    const existingPages = await customPageRepo.getCustomPages({ includeInactive: true });
    const nowIso = new Date().toISOString();

    const newPage: CustomPageRecord = {
      id: randomUUID(),
      slug: validated.slug!,
      aliases: validated.aliases || [],
      title: validated.title!,
      meta_description:
        typeof payload.meta_description === 'string' ? payload.meta_description : '',
      is_active: payload.is_active !== false,
      blocks: validated.blocks || [],
      sort_order:
        typeof payload.sort_order === 'number' && Number.isFinite(payload.sort_order)
          ? Math.round(payload.sort_order)
          : existingPages.length + 1,
      legacy_key: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (isSupabaseConfigured && supabaseAdmin) {
      let createdInTable = false;
      if (localStore.shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .insert({
            id: newPage.id,
            slug: newPage.slug,
            aliases: newPage.aliases,
            title: newPage.title,
            meta_description: newPage.meta_description,
            is_active: newPage.is_active,
            blocks: newPage.blocks,
            sort_order: newPage.sort_order,
            legacy_key: null,
          })
          .select('*')
          .single();
        if (!error && data) {
          const mapped = localStore.mapCustomPageRow(data, newPage.sort_order);
          localStore.syncLocalCustomPages([...existingPages, mapped]);
          createdInTable = true;
          return mapped;
        }
        if (error && !localStore.handleCustomPagesTableError(error)) {
          if (error.code === '23505') {
            throw new CustomPageValidationError(
              `Slug "/${newPage.slug}" đã tồn tại trong cơ sở dữ liệu.`,
              409
            );
          }
          throw error;
        }
      }
      if (!createdInTable) {
        const updated = [...existingPages, newPage];
        await localStore.writeSupabaseFallbackCustomPages(updated);
      }
    }

    localStore.syncLocalCustomPages([...existingPages, newPage]);
    return newPage;
  },

  async updateCustomPage(
    id: string,
    payload: Partial<CustomPageRecord>
  ): Promise<CustomPageRecord> {
    const cleanId = String(id || '').trim();
    const existingPages = await customPageRepo.getCustomPages({ includeInactive: true });
    const target = existingPages.find((p) => p.id === cleanId);
    if (!target) {
      throw new CustomPageValidationError('Không tìm thấy trang cần cập nhật.', 404);
    }

    const validated = await customPageRepo.validateCustomPageInput(payload, {
      excludeId: target.id,
      isUpdate: true,
    });

    const updatedPage: CustomPageRecord = {
      ...target,
      title: validated.title !== undefined ? validated.title : target.title,
      slug: validated.slug !== undefined ? validated.slug : target.slug,
      aliases: validated.aliases !== undefined ? validated.aliases : target.aliases,
      meta_description:
        payload.meta_description !== undefined
          ? String(payload.meta_description || '')
          : target.meta_description,
      is_active:
        payload.is_active !== undefined ? Boolean(payload.is_active) : target.is_active,
      blocks: validated.blocks !== undefined ? validated.blocks : target.blocks,
      sort_order:
        typeof payload.sort_order === 'number' && Number.isFinite(payload.sort_order)
          ? Math.round(payload.sort_order)
          : target.sort_order,
      updated_at: new Date().toISOString(),
    };

    const nextPages = existingPages.map((p) => (p.id === target.id ? updatedPage : p));

    if (isSupabaseConfigured && supabaseAdmin) {
      let updatedInTable = false;
      if (localStore.shouldTryCustomPagesTable()) {
        const { data, error } = await supabaseAdmin
          .from('custom_pages')
          .update({
            title: updatedPage.title,
            slug: updatedPage.slug,
            aliases: updatedPage.aliases,
            meta_description: updatedPage.meta_description,
            is_active: updatedPage.is_active,
            blocks: updatedPage.blocks,
            sort_order: updatedPage.sort_order,
            updated_at: updatedPage.updated_at,
          })
          .eq('id', target.id)
          .select('*')
          .single();
        if (!error && data) {
          const mapped = localStore.mapCustomPageRow(data, updatedPage.sort_order);
          localStore.syncLocalCustomPages(
            existingPages.map((p) => (p.id === target.id ? mapped : p))
          );
          updatedInTable = true;
          return mapped;
        }
        if (error && !localStore.handleCustomPagesTableError(error)) {
          if (error.code === '23505') {
            throw new CustomPageValidationError(
              `Slug "/${updatedPage.slug}" đã tồn tại trong cơ sở dữ liệu.`,
              409
            );
          }
          throw error;
        }
      }
      if (!updatedInTable) {
        await localStore.writeSupabaseFallbackCustomPages(nextPages);
      }
    }

    localStore.syncLocalCustomPages(nextPages);
    return updatedPage;
  },

  async deleteCustomPage(id: string): Promise<CustomPageRecord | null> {
    const cleanId = String(id || '').trim();
    const existingPages = await customPageRepo.getCustomPages({ includeInactive: true });
    const target = existingPages.find((p) => p.id === cleanId);
    if (!target) {
      return null;
    }

    const remaining = existingPages.filter((p) => p.id !== target.id);

    if (isSupabaseConfigured && supabaseAdmin) {
      let deletedFromTable = false;
      if (localStore.shouldTryCustomPagesTable()) {
        const { error } = await supabaseAdmin
          .from('custom_pages')
          .delete()
          .eq('id', target.id);
        if (!error) {
          deletedFromTable = true;
        } else if (!localStore.handleCustomPagesTableError(error)) {
          throw error;
        }
      }
      if (!deletedFromTable) {
        await localStore.writeSupabaseFallbackCustomPages(remaining);
      }
    }

    localStore.syncLocalCustomPages(remaining);
    return target;
  },
};
